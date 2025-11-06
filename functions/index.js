const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions");
const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");
const { Client } = require("@notionhq/client");

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

// Pocket API OAuth endpoints
const POCKET_REQUEST_TOKEN_URL = "https://getpocket.com/v3/oauth/request";
const POCKET_AUTHORIZE_URL = "https://getpocket.com/auth/authorize";
const POCKET_ACCESS_TOKEN_URL = "https://getpocket.com/v3/oauth/authorize";

// Store request tokens temporarily (in production, use a database)
const requestTokens = new Map();

/**
 * Step 1: Get request token from Pocket API
 */
app.post("/api/auth/request-token", async (req, res) => {
  try {
    const { consumerKey, redirectUri } = req.body;

    if (!consumerKey) {
      return res.status(400).json({ error: "Consumer key is required" });
    }

    const response = await fetch(POCKET_REQUEST_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF8",
        "X-Accept": "application/json",
      },
      body: JSON.stringify({
        consumer_key: consumerKey,
        redirect_uri:
          redirectUri ||
          `${req.get("origin") || "http://localhost:5000"}/auth/callback`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("Pocket API error:", errorText || `HTTP ${response.status}`);
      return res
        .status(response.status)
        .json({ error: "Failed to get request token" });
    }

    let data;
    try {
      data = await response.json();
    } catch (parseError) {
      logger.error("Failed to parse Pocket API response:", parseError);
      return res
        .status(500)
        .json({ error: "Invalid response from Pocket API" });
    }

    const requestToken = data.code;

    if (!requestToken) {
      logger.error("No request token received from Pocket API", data);
      return res
        .status(500)
        .json({ error: "No request token received from Pocket API" });
    }

    // Store the request token temporarily
    requestTokens.set(requestToken, {
      consumerKey,
      timestamp: Date.now(),
    });

    // Clean up old tokens (older than 1 hour)
    for (const [token, info] of requestTokens.entries()) {
      if (Date.now() - info.timestamp > 3600000) {
        requestTokens.delete(token);
      }
    }

    const authUrl = `${POCKET_AUTHORIZE_URL}?request_token=${requestToken}&redirect_uri=${encodeURIComponent(
      redirectUri ||
        `${req.get("origin") || "http://localhost:5000"}/auth/callback`
    )}`;

    res.json({
      requestToken,
      authUrl,
    });
  } catch (error) {
    logger.error("Error getting request token:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Step 2: Exchange request token for access token
 */
app.post("/api/auth/access-token", async (req, res) => {
  try {
    const { requestToken } = req.body;

    if (!requestToken) {
      return res.status(400).json({ error: "Request token is required" });
    }

    const tokenInfo = requestTokens.get(requestToken);
    if (!tokenInfo) {
      return res
        .status(400)
        .json({ error: "Invalid or expired request token" });
    }

    const response = await fetch(POCKET_ACCESS_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF8",
        "X-Accept": "application/json",
      },
      body: JSON.stringify({
        consumer_key: tokenInfo.consumerKey,
        code: requestToken,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("Pocket API error:", errorText || `HTTP ${response.status}`);
      return res
        .status(response.status)
        .json({ error: "Failed to get access token" });
    }

    let data;
    try {
      data = await response.json();
    } catch (parseError) {
      logger.error("Failed to parse Pocket API response:", parseError);
      return res
        .status(500)
        .json({ error: "Invalid response from Pocket API" });
    }

    // Clean up the used request token
    requestTokens.delete(requestToken);

    if (!data.access_token) {
      logger.error("No access token received from Pocket API", data);
      return res
        .status(500)
        .json({ error: "No access token received from Pocket API" });
    }

    res.json({
      accessToken: data.access_token,
      username: data.username,
    });
  } catch (error) {
    logger.error("Error getting access token:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Health check endpoint
 */
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

/**
 * Get stored request tokens (for debugging)
 */
app.get("/api/debug/tokens", (req, res) => {
  const tokenCount = requestTokens.size;
  const tokens = Array.from(requestTokens.keys()).map((token) => ({
    token: token.substring(0, 8) + "...",
    timestamp: requestTokens.get(token).timestamp,
  }));
  res.json({ tokenCount, tokens });
});

/**
 * Test access token by fetching user's Pocket items
 */
app.post("/api/test-access", async (req, res) => {
  try {
    const { consumerKey, accessToken } = req.body;

    if (!consumerKey || !accessToken) {
      return res.status(400).json({
        error: "Both consumerKey and accessToken are required",
      });
    }

    const response = await fetch("https://getpocket.com/v3/get", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF8",
        "X-Accept": "application/json",
      },
      body: JSON.stringify({
        consumer_key: consumerKey,
        access_token: accessToken,
        count: 5,
        sort: "newest",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("Pocket API error:", errorText || `HTTP ${response.status}`);
      return res
        .status(response.status)
        .json({ error: "Failed to fetch Pocket data" });
    }

    let data;
    try {
      data = await response.json();
    } catch (parseError) {
      logger.error("Failed to parse Pocket API response:", parseError);
      return res
        .status(500)
        .json({ error: "Invalid response from Pocket API" });
    }

    // Transform the data for better display
    const items = data.list ? Object.values(data.list) : [];
    const transformedItems = items.slice(0, 5).map((item) => ({
      id: item.item_id,
      title: item.resolved_title || item.given_title || "No title",
      url: item.resolved_url || item.given_url,
      excerpt: item.excerpt || "No excerpt available",
      timeAdded: new Date(parseInt(item.time_added) * 1000).toISOString(),
      wordCount: item.word_count || 0,
      tags: item.tags ? Object.keys(item.tags) : [],
    }));

    res.json({
      success: true,
      itemCount: items.length,
      items: transformedItems,
      message: `Successfully retrieved ${items.length} items from your Pocket`,
    });
  } catch (error) {
    logger.error("Error testing access token:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Save Pocket items to Notion database
 */
app.post("/api/save-to-notion", async (req, res) => {
  try {
    const { consumerKey, accessToken, notionToken, databaseId } = req.body;

    if (!consumerKey || !accessToken || !notionToken || !databaseId) {
      return res.status(400).json({
        error:
          "consumerKey, accessToken, notionToken, and databaseId are all required",
      });
    }

    // Initialize Notion client
    const notion = new Client({ auth: notionToken });

    // First, fetch items from Pocket
    const pocketResponse = await fetch("https://getpocket.com/v3/get", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF8",
        "X-Accept": "application/json",
      },
      body: JSON.stringify({
        consumer_key: consumerKey,
        access_token: accessToken,
        count: 10,
        sort: "newest",
      }),
    });

    if (!pocketResponse.ok) {
      const errorText = await pocketResponse.text();
      logger.error(
        "Pocket API error:",
        errorText || `HTTP ${pocketResponse.status}`
      );
      return res
        .status(pocketResponse.status)
        .json({ error: "Failed to fetch Pocket data" });
    }

    let pocketData;
    try {
      pocketData = await pocketResponse.json();
    } catch (parseError) {
      logger.error("Failed to parse Pocket API response:", parseError);
      return res
        .status(500)
        .json({ error: "Invalid response from Pocket API" });
    }

    const items = pocketData.list ? Object.values(pocketData.list) : [];

    if (items.length === 0) {
      return res.json({
        success: true,
        message: "No items found in Pocket to save",
        savedCount: 0,
      });
    }

    // Save each item to Notion
    const savedItems = [];
    const errors = [];

    for (const item of items.slice(0, 10)) {
      // Limit to 10 items to avoid rate limits
      try {
        const notionPage = await notion.pages.create({
          parent: { database_id: databaseId },
          properties: {
            Title: {
              title: [
                {
                  text: {
                    content:
                      item.resolved_title || item.given_title || "No title",
                  },
                },
              ],
            },
            URL: {
              url: item.resolved_url || item.given_url || "",
            },
            Excerpt: {
              rich_text: [
                {
                  text: {
                    content: (item.excerpt || "No excerpt available").substring(
                      0,
                      2000
                    ), // Notion has a 2000 char limit
                  },
                },
              ],
            },
            "Date Added": {
              date: {
                start: new Date(parseInt(item.time_added) * 1000)
                  .toISOString()
                  .split("T")[0],
              },
            },
            "Word Count": {
              number: parseInt(item.word_count) || 0,
            },
            Tags: {
              multi_select: Object.keys(item.tags || {})
                .slice(0, 5)
                .map((tag) => ({ name: tag })),
            },
            Source: {
              select: {
                name: "Pocket",
              },
            },
          },
        });

        savedItems.push({
          id: notionPage.id,
          title: item.resolved_title || item.given_title || "No title",
          url: item.resolved_url || item.given_url,
        });

        // Small delay to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch (notionError) {
        logger.error("Error saving item to Notion:", notionError);
        errors.push({
          item: item.resolved_title || item.given_title || "Unknown item",
          error: notionError.message,
        });
      }
    }

    res.json({
      success: true,
      message: `Successfully saved ${savedItems.length} items to Notion`,
      savedCount: savedItems.length,
      totalItems: items.length,
      savedItems: savedItems,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    logger.error("Error saving to Notion:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

exports.api = onRequest(app);

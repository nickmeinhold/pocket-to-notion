# Pocket API OAuth Web App

This is a Firebase Functions-based web application that implements OAuth authentication for the Pocket API, allowing you to convert a consumer key into an access token.

## Features

- 🔐 Complete OAuth 2.0 flow for Pocket API
- 🚀 Firebase Functions backend
- 🌐 Simple HTML/JavaScript frontend
- 🔄 Real-time token exchange
- 📱 Mobile-friendly interface

## Setup

### Prerequisites

1. Create a firebase project on the Blaze plan
1. **Pocket API Consumer Key**: Get one from [Pocket Developer Portal](https://getpocket.com/developer/)
1. **Node.js**: Version 20 or higher
1. **Firebase CLI**: Install with `npm install -g firebase-tools`

### Installation

1. **Clone and install dependencies:**

   ```bash
   npm install
   cd functions && npm install && cd ..
   ```

2. **Initialize Firebase (optional - for deployment):**

   ```bash
   firebase login
   firebase init
   ```

3. **Start the development server:**

   ```bash
   npm run dev
   ```

   This will start:

   - Firebase Functions emulator on http://localhost:5002
   - Hosting emulator on http://localhost:5001

## Usage

1. **Open the web app** at http://localhost:5001
2. **Enter your Pocket API consumer key**
3. **Click "Start OAuth Flow"** to get a request token
4. **Click "Open Authorization Page"** to authorize the app with Pocket
5. **Return to the app** and click "Get Access Token"
6. **Copy your access token** for use in API calls

## API Endpoints

The Firebase Functions provide these API endpoints:

### `POST /api/auth/request-token`

Gets a request token from Pocket API.

**Request:**

```json
{
  "consumerKey": "your-consumer-key",
  "redirectUri": "http://localhost:5001/auth/callback"
}
```

**Response:**

```json
{
  "requestToken": "request-token-code",
  "authUrl": "https://getpocket.com/auth/authorize?request_token=..."
}
```

### `POST /api/auth/access-token`

Exchanges request token for access token.

**Request:**

```json
{
  "requestToken": "request-token-code"
}
```

**Response:**

```json
{
  "accessToken": "access-token",
  "username": "pocket-username"
}
```

### `GET /api/health`

Health check endpoint.

### `GET /api/debug/tokens`

Debug endpoint to see stored request tokens.

## OAuth Flow

1. **Request Token**: App gets a request token from Pocket
2. **Authorization**: User visits Pocket's auth page and approves the app
3. **Access Token**: App exchanges the approved request token for an access token
4. **API Access**: Use the access token to make authenticated API calls

## Using the Access Token

Once you have an access token, you can make API calls to Pocket:

```bash
curl -X POST https://getpocket.com/v3/get \
  -H "Content-Type: application/json" \
  -d '{
    "consumer_key": "your-consumer-key",
    "access_token": "your-access-token",
    "count": 10
  }'
```

## Deployment

### Deploy to Firebase

1. **Set up Firebase project:**

   ```bash
   firebase use --add
   ```

2. **Deploy:**
   ```bash
   npm run deploy
   ```

### Environment Variables

For production deployment, you may want to set environment variables:

```bash
firebase functions:config:set pocket.consumer_key="your-key"
```

## Security Notes

- Request tokens are stored in memory temporarily (1 hour expiration)
- For production, consider using a database for token storage
- HTTPS is required for production OAuth flows
- Never expose your consumer key in client-side code in production

## Development

- **Local development:** `npm run dev`
- **Functions only:** `npm run serve`
- **View logs:** `npm run logs`

## Troubleshooting

### Common Issues

1. **"Invalid consumer key"**: Make sure your Pocket API key is correct
2. **"Invalid request token"**: The token may have expired (1 hour limit)
3. **CORS errors**: Make sure you're accessing the correct localhost URLs

### Debug Endpoints

- Check stored tokens: http://localhost:5001/pocket-api-auth/us-central1/api/debug/tokens
- Health check: http://localhost:5001/pocket-api-auth/us-central1/api/health

## License

MIT

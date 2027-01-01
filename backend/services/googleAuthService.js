const { OAuth2Client } = require('google-auth-library');
const { AppError } = require('../middleware/errorHandler');

let cachedClient = null;

function getGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || '').trim();
}

function getOAuthClient() {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new AppError('Google Sign-In is not configured on the server (GOOGLE_CLIENT_ID missing).', 503);
  }
  if (!cachedClient) {
    cachedClient = new OAuth2Client(clientId);
  }
  return { client: cachedClient, clientId };
}

async function verifyGoogleIdToken(credential) {
  const cleanToken = String(credential || '').trim();
  if (!cleanToken) {
    throw new AppError('Google ID token credential is required.', 400);
  }

  const { client, clientId } = getOAuthClient();
  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken: cleanToken,
      audience: clientId
    });
  } catch {
    throw new AppError('Invalid or expired Google credential.', 401);
  }

  const payload = ticket && typeof ticket.getPayload === 'function' ? ticket.getPayload() : null;
  if (!payload || !payload.sub || !payload.email) {
    throw new AppError('Google token payload is missing account identity.', 401);
  }

  if (payload.email_verified === false) {
    throw new AppError('Google account email is not verified.', 401);
  }

  return {
    googleId: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0] || 'User').trim(),
    picture: payload.picture ? String(payload.picture) : null
  };
}

module.exports = {
  getGoogleClientId,
  verifyGoogleIdToken
};
const { google } = require('googleapis');
const { AppError } = require('../middleware/errorHandler');

const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
const MAX_EMAILS_PER_FETCH = 20;
const CATCHUP_OVERLAP_MS = 2 * 60 * 1000;

const SAMPLE_EMAILS = [
  {
    messageId: 'gm_msg_101',
    sender: 'prof.smith@university.edu',
    subject: 'Urgent: Final Project Deadline Extended',
    body: 'Please note that the final project deadline has been moved to Friday 5 PM.',
    receivedAt: '2026-12-23T09:00:00.000Z'
  },
  {
    messageId: 'gm_msg_102',
    sender: 'promotions@lotto-winners.example',
    subject: 'CONGRATULATIONS! Claim your FREE cash prize now!',
    body: 'You won a lottery cash prize. Click here to claim free money!',
    receivedAt: '2026-12-23T09:05:00.000Z'
  },
  {
    messageId: 'gm_msg_103',
    sender: 'newsletter@techdigest.example',
    subject: 'Weekly JavaScript Roundup #412',
    body: 'Top 10 articles from this week in Node.js and web development.',
    receivedAt: '2026-12-23T09:10:00.000Z'
  },
  {
    messageId: 'gm_msg_104',
    sender: 'billing@vendor.example',
    subject: 'Invoice #9904 payment reminder',
    body: 'Your invoice #9904 is ready for payment.',
    receivedAt: '2026-12-23T09:15:00.000Z'
  }
];

function isMockGmail() {
  return process.env.MOCK_GMAIL === 'true';
}

function getOAuthConfig() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const redirectUri = process.env.GMAIL_REDIRECT_URI || 'http://localhost:5000/api/gmail/callback';

  if (!isMockGmail() && (!clientId || !clientSecret)) {
    throw new AppError(
      'GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET are required when MOCK_GMAIL is not true.',
      500
    );
  }

  return {
    clientId: clientId || 'PLACEHOLDER_CLIENT_ID',
    clientSecret: clientSecret || 'PLACEHOLDER_CLIENT_SECRET',
    redirectUri
  };
}

function createOAuthClient(deps = {}) {
  if (deps.oauth2Client) {
    return deps.oauth2Client;
  }
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

function createGmailClient(auth, deps = {}) {
  if (deps.gmailClient) {
    return deps.gmailClient;
  }
  return google.gmail({ version: 'v1', auth });
}

function decodeBase64Url(data) {
  if (!data) return '';
  const normalized = String(data).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function stripHtmlToPlainText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\r?\n/g, '\n')
    .replace(/\r?\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function extractPlainTextBody(payload) {
  if (!payload) return '';

  const plainParts = [];
  const htmlParts = [];

  function walk(part) {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();

    if (mime === 'text/plain' && part.body && part.body.data) {
      plainParts.push(decodeBase64Url(part.body.data));
    } else if (mime === 'text/html' && part.body && part.body.data) {
      htmlParts.push(decodeBase64Url(part.body.data));
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(payload);

  if (plainParts.length > 0) {
    return plainParts.join('\n').replace(/\r\n/g, '\n').trim();
  }
  if (htmlParts.length > 0) {
    return stripHtmlToPlainText(htmlParts.join('\n'));
  }
  if (payload.body && payload.body.data) {
    const raw = decodeBase64Url(payload.body.data);
    return /<[a-z][\s\S]*>/i.test(raw) ? stripHtmlToPlainText(raw) : raw.trim();
  }
  return '';
}

function getHeader(headers, name) {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => String(h.name || '').toLowerCase() === target);
  return match ? String(match.value || '').trim() : '';
}

function isTokenRevokedOrExpiredError(err) {
  const status = err?.code || err?.status || err?.response?.status;
  const oauthError = err?.response?.data?.error;
  const message = String(err?.message || '');
  return (
    status === 401 ||
    oauthError === 'invalid_grant' ||
    /invalid_grant|invalid credentials|token has been expired or revoked/i.test(message)
  );
}

async function getAuthUrl(userId, stateToken, deps = {}) {
  if (!stateToken || !String(stateToken).trim()) {
    throw new Error('Signed OAuth stateToken is required.');
  }

  const state = String(stateToken).trim();

  if (isMockGmail() && !deps.oauth2Client) {
    const clientId = process.env.GMAIL_CLIENT_ID || 'PLACEHOLDER_CLIENT_ID';
    const redirectUri = process.env.GMAIL_REDIRECT_URI || 'http://localhost:5000/api/gmail/callback';
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      scope: GMAIL_SCOPES.join(' '),
      state
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  const oauth2Client = createOAuthClient(deps);
  console.log('[gmail:step] connect-url', {
    status: 'ok',
    mockGmail: false,
    accessType: 'offline',
    prompt: 'consent',
    scope: GMAIL_SCOPES[0]
  });
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GMAIL_SCOPES,
    state
  });
}

function sanitizeOAuthMessage(raw) {
  if (!raw) return null;
  return String(raw)
    .replace(/GOCSPX-[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/ya29\.[A-Za-z0-9._-]+/g, '[REDACTED]')
    .replace(/1\/\/[A-Za-z0-9._-]+/g, '[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:code|state|token|refresh_token|access_token|client_secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .slice(0, 240);
}

function logSafeGmailError(context, err) {
  const status = err?.response?.status || err?.status || (typeof err?.code === 'number' ? err.code : null);
  const rawError = err?.response?.data?.error;
  const errorCode =
    typeof rawError === 'string'
      ? rawError
      : rawError && typeof rawError === 'object'
      ? rawError.status || rawError.code || null
      : typeof err?.code === 'string'
      ? err.code
      : null;
  const errorDescription =
    err?.response?.data?.error_description ||
    (rawError && typeof rawError === 'object' ? rawError.message : null) ||
    err?.message ||
    null;

  console.error('[gmailService]', context, {
    status: status || undefined,
    errorCode: errorCode || undefined,
    message: sanitizeOAuthMessage(errorDescription) || 'Unknown error'
  });
}

async function handleCallback(code, deps = {}) {
  if (!code || !String(code).trim()) {
    throw new AppError('Authorization code is required.', 400);
  }

  const cleanCode = String(code).trim();

  if (isMockGmail() && !deps.oauth2Client) {
    return {
      refreshToken: `placeholder_refresh_${cleanCode}`,
      email: 'connected.user@gmail.com'
    };
  }

  try {
    const oauth2Client = createOAuthClient(deps);
    console.log('[gmail:step] code-exchange:start', { status: 'running' });
    const { tokens } = await oauth2Client.getToken(cleanCode);
    console.log('[gmail:step] code-exchange:done', {
      status: 'ok',
      hasRefreshToken: Boolean(tokens && tokens.refresh_token)
    });

    if (!tokens || !tokens.refresh_token) {
      logSafeGmailError('handleCallback:missing_refresh_token', {
        message: 'Google token response did not include refresh_token'
      });
      throw new AppError(
        'Gmail did not return a refresh token. Please Reconnect Gmail and grant consent.',
        400
      );
    }

    oauth2Client.setCredentials(tokens);
    const gmail = createGmailClient(oauth2Client, deps);
    console.log('[gmail:step] profile-fetch:start', { status: 'running' });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    console.log('[gmail:step] profile-fetch:done', {
      status: 'ok',
      hasEmail: Boolean(profile?.data?.emailAddress)
    });

    return {
      refreshToken: tokens.refresh_token,
      email: profile?.data?.emailAddress || null
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    logSafeGmailError('handleCallback', err);
    if (isTokenRevokedOrExpiredError(err)) {
      throw new AppError('Gmail authorization expired or was revoked. Please Reconnect Gmail.', 401);
    }
    throw new AppError('Failed to complete Gmail OAuth callback.', 400);
  }
}

async function fetchNewEmails(user, deps = {}) {
  if (!user || !user.id) {
    return [];
  }

  if (isMockGmail() && !deps.oauth2Client && !deps.gmailClient) {
    return SAMPLE_EMAILS.map((item) => ({ ...item }));
  }

  if (!user.refreshToken) {
    throw new AppError('Gmail token missing. Please Reconnect Gmail.', 401);
  }

  const connectedMs = user.connectedAt ? new Date(user.connectedAt).getTime() : NaN;
  const hasConnectedTimestamp = Number.isFinite(connectedMs);
  const lastCheckedMs = user.lastCheckedAt ? new Date(user.lastCheckedAt).getTime() : NaN;
  const hasLastCheckedTimestamp = Number.isFinite(lastCheckedMs);

  let afterMs = null;
  if (hasLastCheckedTimestamp) {
    afterMs = lastCheckedMs - CATCHUP_OVERLAP_MS;
    if (hasConnectedTimestamp && afterMs < connectedMs) {
      afterMs = connectedMs;
    }
  } else if (hasConnectedTimestamp) {
    afterMs = connectedMs;
  }

  let q = 'in:inbox is:unread';
  if (afterMs !== null) {
    const afterEpochSec = Math.floor(afterMs / 1000);
    q += ` after:${afterEpochSec}`;
  }

  try {
    const oauth2Client = createOAuthClient(deps);
    oauth2Client.setCredentials({ refresh_token: user.refreshToken });
    const gmail = createGmailClient(oauth2Client, deps);

    const listRes = await gmail.users.messages.list({
      userId: 'me',
      q,
      maxResults: MAX_EMAILS_PER_FETCH
    });

    const messageRefs = Array.isArray(listRes?.data?.messages) ? listRes.data.messages : [];
    const results = [];

    for (const ref of messageRefs.slice(0, MAX_EMAILS_PER_FETCH)) {
      const msgRes = await gmail.users.messages.get({
        userId: 'me',
        id: ref.id,
        format: 'full'
      });

      const msg = msgRes?.data;
      if (!msg || !msg.id) continue;

      const headers = msg.payload?.headers || [];
      const sender = getHeader(headers, 'From') || 'unknown@unknown';
      const subject = getHeader(headers, 'Subject') || '(no subject)';
      const dateHeader = getHeader(headers, 'Date');

      const internalMs = msg.internalDate ? Number(msg.internalDate) : NaN;
      const parsedHeaderMs = dateHeader ? new Date(dateHeader).getTime() : NaN;
      const receivedMs = Number.isFinite(internalMs)
        ? internalMs
        : Number.isFinite(parsedHeaderMs)
        ? parsedHeaderMs
        : Date.now();

      if (afterMs !== null && receivedMs < afterMs) {
        continue;
      }

      const body = extractPlainTextBody(msg.payload) || String(msg.snippet || '').trim();

      results.push({
        messageId: msg.id,
        sender,
        subject,
        body,
        receivedAt: new Date(receivedMs).toISOString()
      });
    }

    return results;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isTokenRevokedOrExpiredError(err)) {
      throw new AppError('Gmail token expired or revoked. Please Reconnect Gmail.', 401);
    }
    throw new AppError('Failed to fetch emails from Gmail.', 502);
  }
}

async function fetchEmailById(user, messageId, deps = {}) {
  if (!user || !user.id || !messageId) {
    return null;
  }

  if (isMockGmail() && !deps.oauth2Client && !deps.gmailClient) {
    const found = SAMPLE_EMAILS.find((item) => item.messageId === messageId);
    return found ? { ...found } : null;
  }

  if (!user.refreshToken) {
    throw new AppError('Gmail token missing. Please Reconnect Gmail.', 401);
  }

  try {
    const oauth2Client = createOAuthClient(deps);
    oauth2Client.setCredentials({ refresh_token: user.refreshToken });
    const gmail = createGmailClient(oauth2Client, deps);

    const msgRes = await gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full'
    });

    const msg = msgRes?.data;
    if (!msg || !msg.id) return null;

    const headers = msg.payload?.headers || [];
    const sender = getHeader(headers, 'From') || 'unknown@unknown';
    const subject = getHeader(headers, 'Subject') || '(no subject)';
    const dateHeader = getHeader(headers, 'Date');

    const internalMs = msg.internalDate ? Number(msg.internalDate) : NaN;
    const parsedHeaderMs = dateHeader ? new Date(dateHeader).getTime() : NaN;
    const receivedMs = Number.isFinite(internalMs)
      ? internalMs
      : Number.isFinite(parsedHeaderMs)
      ? parsedHeaderMs
      : Date.now();

    const body = extractPlainTextBody(msg.payload) || String(msg.snippet || '').trim();

    return {
      messageId: msg.id,
      sender,
      subject,
      body,
      receivedAt: new Date(receivedMs).toISOString()
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const status = err?.code || err?.status || err?.response?.status;
    if (status === 404) {
      return null;
    }
    if (isTokenRevokedOrExpiredError(err)) {
      throw new AppError('Gmail token expired or revoked. Please Reconnect Gmail.', 401);
    }
    throw new AppError('Failed to fetch email from Gmail.', 502);
  }
}

async function revokeToken(refreshToken, deps = {}) {
  if (!refreshToken) {
    return { revoked: false };
  }

  if (isMockGmail() && !deps.oauth2Client) {
    return { revoked: true, mock: true };
  }

  try {
    const oauth2Client = createOAuthClient(deps);
    await oauth2Client.revokeToken(refreshToken);
    return { revoked: true };
  } catch {
    // Token may already be expired/revoked on Google's side; still allow local deletion
    return { revoked: false };
  }
}

module.exports = {
  GMAIL_SCOPES,
  MAX_EMAILS_PER_FETCH,
  CATCHUP_OVERLAP_MS,
  decodeBase64Url,
  stripHtmlToPlainText,
  extractPlainTextBody,
  getAuthUrl,
  handleCallback,
  fetchNewEmails,
  fetchEmailById,
  revokeToken
};

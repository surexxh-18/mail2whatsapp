const crypto = require('crypto');
const gmailService = require('../services/gmailService');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const { AppError } = require('../middleware/errorHandler');

const STATE_TTL_MS = 15 * 60 * 1000;

function getStateSecret() {
  const secret = process.env.GMAIL_STATE_SECRET;
  if (!secret || !String(secret).trim()) {
    throw new Error('GMAIL_STATE_SECRET environment variable is required.');
  }
  return secret;
}

function createSignedState(userId) {
  const payload = {
    userId,
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + STATE_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getStateSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifySignedState(state) {
  const parts = String(state || '').split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getStateSecret())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || !payload.userId || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getFrontendUrl() {
  const configured = (process.env.CORS_ORIGIN || '').trim();
  return configured && configured !== '*' ? configured : 'http://localhost:5173';
}

async function getConnectUrl(req, res) {
  const state = createSignedState(req.user.id);
  const url = await gmailService.getAuthUrl(req.user.id, state);

  res.status(200).json({
    success: true,
    data: {
      url,
      mockGmail: process.env.MOCK_GMAIL === 'true'
    }
  });
}

async function handleCallback(req, res) {
  const acceptHeader = String(req.headers.accept || '');
  const wantsHtmlRedirect = acceptHeader.includes('text/html');
  const frontendUrl = getFrontendUrl();

  try {
    const { code, state } = req.query || {};
    console.log('[gmail:step] callback:received', {
      status: 'running',
      hasCode: Boolean(code && String(code).trim()),
      hasState: Boolean(state && String(state).trim())
    });

    if (!code || !String(code).trim()) {
      throw new AppError('Missing authorization code.', 400);
    }
    if (!state || !String(state).trim()) {
      throw new AppError('Missing OAuth state parameter.', 400);
    }

    const statePayload = verifySignedState(state);
    if (!statePayload) {
      console.log('[gmail:step] state-verify', { status: 'failed', errorCode: 'INVALID_STATE' });
      throw new AppError('Invalid or expired OAuth state.', 400);
    }
    console.log('[gmail:step] state-verify', { status: 'ok' });

    const user = await userRepository.findById(statePayload.userId);
    if (!user) {
      console.log('[gmail:step] user-lookup', { status: 'failed', errorCode: 'USER_NOT_FOUND' });
      throw new AppError('User for OAuth state was not found.', 404);
    }
    console.log('[gmail:step] user-lookup', { status: 'ok' });

    const tokenData = await gmailService.handleCallback(String(code).trim());
    console.log('[gmail:step] token-encrypt-save:start', { status: 'running' });
    await gmailTokenRepository.upsertToken(user.id, tokenData.refreshToken);
    console.log('[gmail:step] token-encrypt-save:done', { status: 'ok' });

    if (wantsHtmlRedirect) {
      console.log('[gmail:step] redirect', { status: 302, target: '?gmail=connected' });
      return res.redirect(302, `${frontendUrl}/?gmail=connected`);
    }

    return res.status(200).json({
      success: true,
      data: {
        connected: true,
        email: tokenData.email || null
      }
    });
  } catch (err) {
    const status = err?.statusCode || err?.response?.status || err?.status || undefined;
    const rawError = err?.response?.data?.error;
    const errorCode =
      typeof rawError === 'string'
        ? rawError
        : rawError && typeof rawError === 'object'
        ? rawError.status || rawError.code || undefined
        : typeof err?.code === 'string'
        ? err.code
        : undefined;
    const safeMsg = String(err?.message || 'Unknown error')
      .replace(/GOCSPX-[A-Za-z0-9_-]+/g, '[REDACTED]')
      .replace(/ya29\.[A-Za-z0-9._-]+/g, '[REDACTED]')
      .replace(/1\/\/[A-Za-z0-9._-]+/g, '[REDACTED]')
      .replace(/([?&](?:code|state|token|refresh_token|access_token|client_secret)=)[^&\s]+/gi, '$1[REDACTED]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
      .slice(0, 240);

    console.error('[gmailController] handleCallback failed:', {
      status,
      errorCode,
      message: safeMsg
    });

    if (wantsHtmlRedirect) {
      return res.redirect(302, `${frontendUrl}/?gmail=error`);
    }
    throw err;
  }
}

async function disconnectGmail(req, res) {
  const tokenRecord = await gmailTokenRepository.findByUserId(req.user.id);

  if (tokenRecord && tokenRecord.refreshToken) {
    await gmailService.revokeToken(tokenRecord.refreshToken);
    await gmailTokenRepository.deleteByUserId(req.user.id);
  }

  res.status(200).json({
    success: true,
    data: {
      disconnected: true,
      wasConnected: Boolean(tokenRecord)
    }
  });
}

module.exports = {
  createSignedState,
  verifySignedState,
  getConnectUrl,
  handleCallback,
  disconnectGmail
};

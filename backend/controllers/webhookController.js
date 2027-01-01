const crypto = require('crypto');
const notificationRepository = require('../repositories/notificationRepository');
const { AppError } = require('../middleware/errorHandler');

const ALLOWED_WEBHOOK_STATUSES = new Set(['sent', 'delivered', 'read', 'failed']);

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function getVerifyToken() {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!token || !String(token).trim()) {
    throw new AppError('WHATSAPP_VERIFY_TOKEN is not configured.', 500);
  }
  return String(token).trim();
}

function getAppSecret() {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !String(secret).trim()) {
    throw new AppError('WHATSAPP_APP_SECRET is not configured.', 500);
  }
  return String(secret).trim();
}

function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!Buffer.isBuffer(rawBody) || !signatureHeader) {
    return false;
  }
  const provided = String(signatureHeader).trim();
  if (!provided.startsWith('sha256=')) {
    return false;
  }

  const expected =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

  return safeEqualStrings(provided, expected);
}

/**
 * GET /api/webhooks/whatsapp
 * Meta Cloud API verification handshake.
 */
async function verifyWhatsApp(req, res) {
  const mode = req.query['hub.mode'];
  const verifyToken = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const expectedToken = getVerifyToken();

  if (mode === 'subscribe' && verifyToken && safeEqualStrings(verifyToken, expectedToken)) {
    return res.status(200).send(String(challenge ?? ''));
  }

  throw new AppError('Webhook verification failed.', 403);
}

/**
 * POST /api/webhooks/whatsapp
 * Verifies X-Hub-Signature-256 against rawBody and updates notification statuses.
 */
async function handleWhatsAppEvent(req, res) {
  const appSecret = getAppSecret();
  const signatureHeader = req.get('X-Hub-Signature-256');

  if (!verifyWebhookSignature(req.rawBody, signatureHeader, appSecret)) {
    throw new AppError('Invalid webhook signature.', 401);
  }

  const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
  let updatedCount = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const statuses = Array.isArray(change?.value?.statuses) ? change.value.statuses : [];
      for (const item of statuses) {
        const waMessageId = item?.id;
        const status = item?.status;
        if (!waMessageId || !ALLOWED_WEBHOOK_STATUSES.has(status)) {
          continue;
        }
        const updated = await notificationRepository.updateStatusByWaMessageId(
          String(waMessageId),
          status
        );
        if (updated) {
          updatedCount += 1;
        }
      }
    }
  }

  return res.status(200).json({
    success: true,
    data: {
      received: true,
      updatedCount
    }
  });
}

module.exports = {
  verifyWebhookSignature,
  verifyWhatsApp,
  handleWhatsAppEvent
};

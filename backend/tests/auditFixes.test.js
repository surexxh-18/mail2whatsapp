process.env.NODE_ENV = 'test';
process.env.MOCK_MODE = 'true';
process.env.MOCK_GMAIL = 'true';
process.env.MOCK_AI = 'true';
process.env.MOCK_TELEGRAM = 'true';

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const gmailService = require('../services/gmailService');
const whatsappService = require('../services/whatsappService');
const telegramService = require('../services/telegramService');

function makeToken(userId, email) {
  return jwt.sign({ userId, email }, getJwtSecret(), { expiresIn: '1h' });
}

describe('Audit Fixes: Rate Limiting, Fresh schema.sql, and Retry Fallback/Summary', () => {
  it('createRateLimiter enforces max requests and returns 429 with Retry-After', () => {
    const prevFlag = process.env.ENABLE_RATE_LIMIT_IN_TEST;
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    try {
      const limiter = createRateLimiter({ windowMs: 60000, max: 2, message: 'Slow down' });
      const makeRes = () => ({
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k] = v; },
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
      });

      const req = { ip: '127.0.0.1' };
      let nextCalls = 0;
      const next = () => { nextCalls += 1; };

      limiter(req, makeRes(), next);
      limiter(req, makeRes(), next);
      assert.equal(nextCalls, 2);

      const blockedRes = makeRes();
      limiter(req, blockedRes, next);
      assert.equal(nextCalls, 2);
      assert.equal(blockedRes.statusCode, 429);
      assert.equal(blockedRes.body.error.code, 'RATE_LIMITED');
      assert.ok(Number(blockedRes.headers['Retry-After']) >= 1);
    } finally {
      if (prevFlag === undefined) delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
      else process.env.ENABLE_RATE_LIMIT_IN_TEST = prevFlag;
    }
  });

  describe('Fresh schema.sql & retryNotification integration (Test DB only)', () => {
    let server;
    let baseUrl;

    before(async () => {
      await db.setupTestDatabase();
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
      mock.restoreAll();
      if (server) await new Promise((resolve) => server.close(resolve));
      await db.closePool();
    });

    beforeEach(async () => {
      await db.execute('DELETE FROM users');
    });

    afterEach(() => {
      mock.restoreAll();
    });

    it('retryNotification reuses saved summary/urgency and falls back to Telegram when WhatsApp fails', async () => {
      const user = await userRepository.create({
        name: 'Retry User',
        email: 'retry_fb@example.com',
        passwordHash: 'hash',
        whatsappNumber: '+919800000777'
      });
      const token = makeToken(user.id, user.email);

      await gmailTokenRepository.upsertToken(user.id, 'mock_tok');
      await preferenceRepository.upsertByUserId(user.id, {
        preferredSenders: ['vip@example.com'],
        priorityKeywords: [],
        spamKeywords: []
      });
      await userSettingsRepository.upsertByUserId(user.id, {
        fallbackEnabled: true,
        telegramChatId: '555666777'
      });

      const pending = await notificationRepository.createPendingIfNew({
        userId: user.id,
        emailId: 'retry_msg_1',
        sender: 'vip@example.com',
        subject: 'Important Retry'
      });
      await notificationRepository.updateStatusById(pending.id, user.id, {
        status: 'failed',
        summary: 'Saved AI summary line.',
        urgency: 'HIGH',
        matchReason: 'Initial failure'
      });

      mock.method(gmailService, 'fetchEmailById', async () => ({
        messageId: 'retry_msg_1',
        sender: 'vip@example.com',
        subject: 'Important Retry',
        body: 'Original body text',
        receivedAt: new Date().toISOString()
      }));
      mock.method(whatsappService, 'sendAlert', async () => ({
        success: false,
        waMessageId: null,
        error: 'Twilio temporary error'
      }));

      let capturedTgEmail = null;
      mock.method(telegramService, 'sendAlert', async (chatId, email) => {
        capturedTgEmail = { chatId, email };
        return { success: true, messageId: 'tg-retry-99', error: null };
      });

      const res = await fetch(`${baseUrl}/api/notifications/${pending.id}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.notification.status, 'sent');
      assert.equal(body.data.notification.deliveryChannel, 'telegram');
      assert.equal(body.data.notification.summary, 'Saved AI summary line.');
      assert.equal(body.data.notification.urgency, 'HIGH');
      assert.equal(capturedTgEmail.chatId, '555666777');
      assert.equal(capturedTgEmail.email.body, '[HIGH] Saved AI summary line.');
    });
  });
});

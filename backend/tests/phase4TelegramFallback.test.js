process.env.NODE_ENV = 'test';
process.env.MOCK_TELEGRAM = 'true';
process.env.MOCK_GMAIL = 'true';
process.env.MOCK_MODE = 'true';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const telegramService = require('../services/telegramService');
const whatsappService = require('../services/whatsappService');
const emailProcessor = require('../services/emailProcessor');
const automationController = require('../controllers/automationController');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');

function makeToken(userId, email) {
  return jwt.sign({ userId, email }, getJwtSecret(), { expiresIn: '1h' });
}

describe('Phase 4 (Telegram Fallback): Unit & Status-Check Logic', () => {
  it('MOCK_TELEGRAM=true sends mock message without network calls and validates chatId', async () => {
    const bad = await telegramService.sendAlert('abc', { sender: 'a@b.com', subject: 'Hi' });
    assert.equal(bad.success, false);

    const ok = await telegramService.sendAlert('123456789', {
      sender: 'a@b.com',
      subject: 'Urgent',
      body: 'Hello'
    });
    assert.equal(ok.success, true);
    assert.ok(String(ok.messageId).startsWith('tg-mock-'));
  });

  it('fetchTwilioMessageStatus checks Twilio GET status when MOCK_MODE=false and provider=twilio', async () => {
    const prevMock = process.env.MOCK_MODE;
    const prevProvider = process.env.WHATSAPP_PROVIDER;
    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevTok = process.env.TWILIO_AUTH_TOKEN;
    const prevFetch = global.fetch;

    try {
      process.env.MOCK_MODE = 'false';
      process.env.WHATSAPP_PROVIDER = 'twilio';
      process.env.TWILIO_ACCOUNT_SID = 'AC_TEST';
      process.env.TWILIO_AUTH_TOKEN = 'AUTH_TEST';

      global.fetch = async () => ({
        ok: true,
        json: async () => ({ status: 'undelivered', error_message: 'Sandbox not joined' })
      });

      const res = await whatsappService.fetchTwilioMessageStatus('SM123456');
      assert.equal(res.status, 'undelivered');
      assert.equal(res.error, 'Sandbox not joined');
    } finally {
      process.env.MOCK_MODE = prevMock;
      if (prevProvider === undefined) delete process.env.WHATSAPP_PROVIDER;
      else process.env.WHATSAPP_PROVIDER = prevProvider;
      if (prevSid === undefined) delete process.env.TWILIO_ACCOUNT_SID;
      else process.env.TWILIO_ACCOUNT_SID = prevSid;
      if (prevTok === undefined) delete process.env.TWILIO_AUTH_TOKEN;
      else process.env.TWILIO_AUTH_TOKEN = prevTok;
      global.fetch = prevFetch;
    }
  });

  it('falls back to Telegram ONLY when WhatsApp fails (or Twilio status is failed/undelivered), never on success', async () => {
    const makeDeps = ({ fallbackEnabled, telegramChatId, waResult, twilioStatus, onUpdate, onTg }) => ({
      userRepository: {
        findById: async () => ({
          id: 1,
          name: 'Fallback User',
          email: 'fb@example.com',
          whatsappNumber: '+919800000001'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({ refreshToken: 'tok', updatedAt: new Date() })
      },
      preferenceRepository: {
        findByUserId: async () => ({ preferredSenders: ['vip@x.com'], priorityKeywords: [], spamKeywords: [] })
      },
      userSettingsRepository: {
        findByUserId: async () => ({
          autoPollEnabled: false,
          aiSummaryEnabled: false,
          fallbackEnabled,
          telegramChatId
        }),
        updateLastCheckedAt: async () => {}
      },
      notificationRepository: {
        createPendingIfNew: async () => ({ created: true, id: 11 }),
        updateStatusById: async (id, userId, payload) => {
          onUpdate(payload);
          return true;
        }
      },
      gmailService: {
        fetchNewEmails: async () => [
          { messageId: 'm1', sender: 'vip@x.com', subject: 'Alert', body: 'Body', receivedAt: new Date().toISOString() }
        ]
      },
      spamFilter: {
        classify: async () => ({ isSpam: false, isPreferred: true, reason: 'Preferred sender' })
      },
      whatsappService: {
        sendAlert: async () => waResult,
        fetchTwilioMessageStatus: async () => twilioStatus
      },
      telegramService: {
        sendAlert: async (...args) => {
          onTg(...args);
          return { success: true, messageId: 'tg-42', error: null };
        }
      }
    });

    // 1. WhatsApp succeeds -> Telegram NEVER called
    let tgCalls = 0;
    let saved = null;
    await emailProcessor.checkUserEmails(
      1,
      makeDeps({
        fallbackEnabled: true,
        telegramChatId: '123456789',
        waResult: { success: true, waMessageId: 'SM_OK', error: null },
        twilioStatus: { status: 'delivered', error: null },
        onUpdate: (p) => { saved = p; },
        onTg: () => { tgCalls += 1; }
      })
    );
    assert.equal(tgCalls, 0);
    assert.equal(saved.status, 'sent');
    assert.equal(saved.deliveryChannel, 'whatsapp');

    // 2. Twilio accepts, then status=failed -> Telegram fallback triggers
    tgCalls = 0;
    saved = null;
    await emailProcessor.checkUserEmails(
      1,
      makeDeps({
        fallbackEnabled: true,
        telegramChatId: '123456789',
        waResult: { success: true, waMessageId: 'SM_BAD', error: null },
        twilioStatus: { status: 'failed', error: 'Channel error 63015' },
        onUpdate: (p) => { saved = p; },
        onTg: () => { tgCalls += 1; }
      })
    );
    assert.equal(tgCalls, 1);
    assert.equal(saved.status, 'sent');
    assert.equal(saved.deliveryChannel, 'telegram');

    // 3. Fallback OFF -> stays failed, Telegram NEVER called
    tgCalls = 0;
    saved = null;
    await emailProcessor.checkUserEmails(
      1,
      makeDeps({
        fallbackEnabled: false,
        telegramChatId: '123456789',
        waResult: { success: false, waMessageId: null, error: 'Twilio down' },
        twilioStatus: { status: null, error: null },
        onUpdate: (p) => { saved = p; },
        onTg: () => { tgCalls += 1; }
      })
    );
    assert.equal(tgCalls, 0);
    assert.equal(saved.status, 'failed');
  });
});

describe('Phase 4 (Telegram Fallback): API & Live MySQL 8 Integration (Test DB)', () => {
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
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.closePool();
  });

  beforeEach(async () => {
    automationController.resetTelegramTestRateLimit();
    await db.execute('DELETE FROM users');
  });

  it('saves telegramChatId/fallbackEnabled, sends mock Telegram test with rate limit, and records delivery_channel', async () => {
    const user = await userRepository.create({
      name: 'TG User',
      email: 'tg@example.com',
      passwordHash: 'hash',
      whatsappNumber: '+919800000444'
    });
    const token = makeToken(user.id, user.email);

    // Fails when chat ID not set
    const noChat = await fetch(`${baseUrl}/api/automation/telegram/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(noChat.status, 400);

    // Save chat ID & enable fallback
    const saveRes = await fetch(`${baseUrl}/api/automation`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ fallbackEnabled: true, telegramChatId: '987654321' })
    });
    assert.equal(saveRes.status, 200);

    // Mock Telegram test succeeds
    const testOk = await fetch(`${baseUrl}/api/automation/telegram/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const testOkBody = await testOk.json();
    assert.equal(testOk.status, 200);
    assert.equal(testOkBody.data.sent, true);

    // Second call hits 60s rate limit -> 429
    const test429 = await fetch(`${baseUrl}/api/automation/telegram/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(test429.status, 429);

    // Verify delivery_channel persisted when WhatsApp fails in MySQL
    await gmailTokenRepository.upsertToken(user.id, 'mock_tok');
    await preferenceRepository.upsertByUserId(user.id, {
      preferredSenders: [],
      priorityKeywords: ['urgent'],
      spamKeywords: []
    });
    await emailProcessor.checkUserEmails(user.id, {
      whatsappService: {
        sendAlert: async () => ({ success: false, waMessageId: null, error: 'Simulated WA failure' }),
        fetchTwilioMessageStatus: async () => ({ status: null, error: null })
      }
    });

    const rows = await notificationRepository.findByUserId(user.id, { status: 'sent' });
    assert.equal(rows.items.length, 1);
    assert.equal(rows.items[0].deliveryChannel, 'telegram');
  });
});

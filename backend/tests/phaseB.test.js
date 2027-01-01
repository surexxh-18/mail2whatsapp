process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const gmailController = require('../controllers/gmailController');
const emailProcessor = require('../services/emailProcessor');

describe('Phase B: Email Processor Flow (unit with injected deps)', () => {
  it('saves pending first, skips spam & non-preferred, sends only preferred non-spam, and deduplicates', async () => {
    const prevMockMode = process.env.MOCK_MODE;
    process.env.MOCK_MODE = 'true';

    try {
      const savedRows = [];
      const orderLog = [];

      const mockDeps = {
        userRepository: {
          findById: async () => ({
            id: 10,
            name: 'Anu',
            email: 'anu@example.com',
            whatsappNumber: '+919876543210'
          })
        },
        gmailTokenRepository: {
          findByUserId: async () => ({ userId: 10, refreshToken: 'secret_refresh' })
        },
        preferenceRepository: {
          findByUserId: async () => ({
            userId: 10,
            preferredSenders: ['@university.edu'],
            priorityKeywords: ['invoice'],
            spamKeywords: ['casino']
          })
        },
        notificationRepository: {
          createPendingIfNew: async ({ userId, emailId, sender, subject }) => {
            const exists = savedRows.some((r) => r.userId === userId && r.emailId === emailId);
            if (exists) return { created: false, id: null };
            const row = {
              id: savedRows.length + 1,
              userId,
              emailId,
              sender,
              subject,
              status: 'pending',
              matchReason: null,
              waMessageId: null
            };
            savedRows.push(row);
            orderLog.push(`pending:${emailId}`);
            return { created: true, id: row.id };
          },
          updateStatusById: async (id, userId, updates) => {
            const row = savedRows.find((r) => r.id === id && r.userId === userId);
            if (!row) return false;
            Object.assign(row, updates);
            orderLog.push(`${updates.status}:${row.emailId}`);
            return true;
          }
        },
        whatsappService: {
          sendAlert: async (phone, email) => {
            orderLog.push(`sendAlert:${email.messageId}`);
            if (email.messageId === 'gm_fail') {
              return { success: false, waMessageId: null, error: 'Simulated WhatsApp error' };
            }
            return { success: true, waMessageId: `mock-${email.messageId}`, error: null };
          }
        }
      };

      // Inject 5 sample emails including duplicate and failed delivery case
      mockDeps.gmailService = {
        fetchNewEmails: async () => [
          {
            messageId: 'gm_1',
            sender: 'prof@university.edu',
            subject: 'Assignment due',
            body: 'Submit tomorrow',
            receivedAt: '2026-12-24T09:00:00.000Z'
          },
          {
            messageId: 'gm_2',
            sender: 'ads@bad.com',
            subject: 'Win a casino cash prize',
            body: 'Free money',
            receivedAt: '2026-12-24T09:05:00.000Z'
          },
          {
            messageId: 'gm_3',
            sender: 'news@digest.example',
            subject: 'Weekly newsletter',
            body: 'Hello world',
            receivedAt: '2026-12-24T09:10:00.000Z'
          },
          {
            messageId: 'gm_1', // duplicate in same batch
            sender: 'prof@university.edu',
            subject: 'Assignment due',
            body: 'Submit tomorrow',
            receivedAt: '2026-12-24T09:00:00.000Z'
          },
          {
            messageId: 'gm_fail',
            sender: 'billing@vendor.example',
            subject: 'Invoice #10',
            body: 'Due now',
            receivedAt: '2026-12-24T09:15:00.000Z'
          }
        ]
      };

      const summary = await emailProcessor.checkUserEmails(10, mockDeps);

      assert.deepEqual(summary, {
        fetched: 5,
        spam: 1,
        sent: 1,
        skipped: 1,
        failed: 1,
        held: 0
      });

      // Verify pending row was created BEFORE sendAlert ran for gm_1
      const pendingIdx = orderLog.indexOf('pending:gm_1');
      const sendIdx = orderLog.indexOf('sendAlert:gm_1');
      assert.ok(pendingIdx !== -1 && sendIdx !== -1 && pendingIdx < sendIdx);

      // Verify spam & non-preferred never triggered sendAlert
      assert.equal(orderLog.includes('sendAlert:gm_2'), false);
      assert.equal(orderLog.includes('sendAlert:gm_3'), false);

      // Second check on same batch must not send anything again
      const secondRun = await emailProcessor.checkUserEmails(10, mockDeps);
      assert.deepEqual(secondRun, {
        fetched: 5,
        spam: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        held: 0
      });
    } finally {
      if (prevMockMode === undefined) delete process.env.MOCK_MODE;
      else process.env.MOCK_MODE = prevMockMode;
    }
  });
});

describe('Phase B: Preferences, Gmail OAuth, Emails, Notifications & Dashboard HTTP (mocked repos)', () => {
  let server;
  let baseUrl;
  let prevMockMode;
  let prevMockGmail;

  before(async () => {
    prevMockMode = process.env.MOCK_MODE;
    prevMockGmail = process.env.MOCK_GMAIL;
    process.env.MOCK_MODE = 'true';
    process.env.MOCK_GMAIL = 'true';
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (prevMockMode === undefined) delete process.env.MOCK_MODE;
    else process.env.MOCK_MODE = prevMockMode;
    if (prevMockGmail === undefined) delete process.env.MOCK_GMAIL;
    else process.env.MOCK_GMAIL = prevMockGmail;
    await new Promise((resolve) => server.close(resolve));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('handles preferences, signed Gmail OAuth callback, email check, notifications, and dashboard summary', async () => {
    const user = {
      id: 42,
      name: 'Bala',
      email: 'bala@example.com',
      whatsappNumber: '+919876543210'
    };
    const token = jwt.sign({ userId: user.id, email: user.email }, getJwtSecret(), { expiresIn: '1h' });

    const prefsStore = new Map();
    const tokenStore = new Map();
    const notifStore = [];

    mock.method(userRepository, 'findById', async (id) => (id === 42 ? user : null));
    mock.method(preferenceRepository, 'findByUserId', async (userId) =>
      prefsStore.get(userId) || {
        userId,
        preferredSenders: [],
        priorityKeywords: [],
        spamKeywords: [],
        updatedAt: null
      }
    );
    mock.method(preferenceRepository, 'upsertByUserId', async (userId, data) => {
      const updated = {
        id: 1,
        userId,
        preferredSenders: data.preferredSenders,
        priorityKeywords: data.priorityKeywords,
        spamKeywords: data.spamKeywords,
        updatedAt: new Date().toISOString()
      };
      prefsStore.set(userId, updated);
      return updated;
    });
    mock.method(gmailTokenRepository, 'upsertToken', async (userId, refreshToken) => {
      tokenStore.set(userId, { userId, refreshToken });
      return { userId, saved: true };
    });
    mock.method(gmailTokenRepository, 'findByUserId', async (userId) => tokenStore.get(userId) || null);
    mock.method(gmailTokenRepository, 'hasToken', async (userId) => tokenStore.has(userId));
    mock.method(userSettingsRepository, 'updateLastCheckedAt', async () => new Date());
    mock.method(notificationRepository, 'createPendingIfNew', async ({ userId, emailId, sender, subject, matchReason }) => {
      if (notifStore.some((n) => n.userId === userId && n.emailId === emailId)) {
        return { created: false, id: null };
      }
      const row = {
        id: notifStore.length + 1,
        userId,
        emailId,
        sender,
        subject,
        matchReason,
        status: 'pending',
        waMessageId: null,
        sentAt: null
      };
      notifStore.push(row);
      return { created: true, id: row.id };
    });
    mock.method(notificationRepository, 'updateStatusById', async (id, userId, updates) => {
      const row = notifStore.find((n) => n.id === id && n.userId === userId);
      if (!row) return false;
      Object.assign(row, updates);
      return true;
    });
    mock.method(notificationRepository, 'findByUserId', async (userId, { status, limit = 50, offset = 0 } = {}) => {
      let items = notifStore.filter((n) => n.userId === userId);
      if (status) items = items.filter((n) => n.status === status);
      items = [...items].reverse();
      return {
        items: items.slice(Number(offset), Number(offset) + Number(limit)),
        total: items.length,
        limit: Number(limit),
        offset: Number(offset)
      };
    });
    mock.method(notificationRepository, 'getSummaryByUserId', async (userId) => {
      const items = notifStore.filter((n) => n.userId === userId);
      const summary = { total: items.length, pending: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0 };
      for (const n of items) summary[n.status] += 1;
      return summary;
    });

    // 1. Update preferences
    const putPrefs = await fetch(`${baseUrl}/api/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        preferredSenders: ['@university.edu'],
        priorityKeywords: ['invoice'],
        spamKeywords: ['lottery']
      })
    });
    const putPrefsBody = await putPrefs.json();
    assert.equal(putPrefs.status, 200);
    assert.deepEqual(putPrefsBody.data.preferences.preferredSenders, ['@university.edu']);

    // 2. Get preferences
    const getPrefs = await fetch(`${baseUrl}/api/preferences`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(getPrefs.status, 200);

    // 3. Get Gmail connect URL and verify signed state
    const urlRes = await fetch(`${baseUrl}/api/gmail/connect-url`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const urlBody = await urlRes.json();
    assert.equal(urlRes.status, 200);
    const parsedUrl = new URL(urlBody.data.url);
    const signedState = parsedUrl.searchParams.get('state');
    assert.ok(signedState);

    // Tampered state rejected
    const badCb = await fetch(`${baseUrl}/api/gmail/callback?code=abc&state=tampered.sig`);
    assert.equal(badCb.status, 400);

    // Valid callback stores token
    const goodCb = await fetch(
      `${baseUrl}/api/gmail/callback?code=oauth_code_1&state=${encodeURIComponent(signedState)}`
    );
    const goodCbBody = await goodCb.json();
    assert.equal(goodCb.status, 200);
    assert.equal(goodCbBody.data.connected, true);

    // 4. POST /api/emails/check using placeholder gmailService (4 sample emails)
    const checkRes = await fetch(`${baseUrl}/api/emails/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const checkBody = await checkRes.json();
    assert.equal(checkRes.status, 200);
    assert.deepEqual(checkBody.data, {
      fetched: 4,
      spam: 1,
      sent: 2,
      skipped: 1,
      failed: 0,
      held: 0
    });

    // 5. GET /api/notifications (filter status=sent)
    const notifRes = await fetch(`${baseUrl}/api/notifications?status=sent`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const notifBody = await notifRes.json();
    assert.equal(notifRes.status, 200);
    assert.equal(notifBody.data.total, 2);

    // 6. GET /api/dashboard/summary
    const dashRes = await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const dashBody = await dashRes.json();
    assert.equal(dashRes.status, 200);
    assert.equal(dashBody.data.gmailConnected, true);
    assert.equal(dashBody.data.summary.total, 4);
    assert.equal(dashBody.data.summary.sent, 2);
    assert.equal(dashBody.data.summary.skipped, 2);
  });

  it('verifySignedState rejects expired states', () => {
    const expiredPayload = Buffer.from(
      JSON.stringify({ userId: 1, nonce: 'abc', exp: Date.now() - 1000 }),
      'utf8'
    ).toString('base64url');
    assert.equal(gmailController.verifySignedState(`${expiredPayload}.invalid`), null);
  });
});

describe('Phase B: End-to-End Integration (MySQL Test DB)', () => {
  let server;
  let baseUrl;
  let prevMockMode;
  let prevMockGmail;

  before(async () => {
    prevMockMode = process.env.MOCK_MODE;
    prevMockGmail = process.env.MOCK_GMAIL;
    process.env.MOCK_MODE = 'true';
    process.env.MOCK_GMAIL = 'true';
    await db.setupTestDatabase();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (prevMockMode === undefined) delete process.env.MOCK_MODE;
    else process.env.MOCK_MODE = prevMockMode;
    if (prevMockGmail === undefined) delete process.env.MOCK_GMAIL;
    else process.env.MOCK_GMAIL = prevMockGmail;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await db.closePool();
  });

  beforeEach(async () => {
    await db.execute('DELETE FROM users');
  });

  it('runs register -> preferences -> gmail callback -> email check -> notifications -> dashboard against MySQL test DB', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'MySQL User',
        email: 'mysql.phaseb@example.com',
        password: 'Password123!',
        whatsappNumber: '+919876543210'
      })
    });
    const regBody = await reg.json();
    assert.equal(reg.status, 201);
    const token = regBody.data.token;

    await fetch(`${baseUrl}/api/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        preferredSenders: ['@university.edu'],
        priorityKeywords: ['invoice'],
        spamKeywords: ['lottery']
      })
    });

    const urlRes = await fetch(`${baseUrl}/api/gmail/connect-url`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const { data: urlData } = await urlRes.json();
    const state = new URL(urlData.url).searchParams.get('state');

    const cb = await fetch(
      `${baseUrl}/api/gmail/callback?code=code_db&state=${encodeURIComponent(state)}`
    );
    assert.equal(cb.status, 200);

    const check = await fetch(`${baseUrl}/api/emails/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const checkBody = await check.json();
    assert.equal(check.status, 200);
    assert.deepEqual(checkBody.data, { fetched: 4, spam: 1, sent: 2, skipped: 1, failed: 0, held: 0 });

    // Second check deduplicates
    const check2 = await fetch(`${baseUrl}/api/emails/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const check2Body = await check2.json();
    assert.deepEqual(check2Body.data, { fetched: 4, spam: 0, sent: 0, skipped: 0, failed: 0, held: 0 });
  });
});

process.env.NODE_ENV = 'test';

const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');

describe('Phase F: Cross-User Isolation, Docs & Env Hygiene', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('isolates preferences, notifications, and dashboard summary strictly to authenticated user', async () => {
    const users = new Map([
      [1, { id: 1, name: 'User A', email: 'a@example.com', whatsappNumber: '+919876543210' }],
      [2, { id: 2, name: 'User B', email: 'b@example.com', whatsappNumber: '+919876500000' }]
    ]);

    const userANotifs = [
      {
        id: 1,
        userId: 1,
        emailId: 'secret_a_1',
        sender: 'vip@secret.com',
        subject: 'Confidential A',
        matchReason: 'Preferred',
        status: 'sent',
        waMessageId: 'mock-a1',
        sentAt: '2026-12-24T10:00:00.000Z'
      }
    ];

    mock.method(userRepository, 'findById', async (id) => users.get(id) || null);
    mock.method(preferenceRepository, 'findByUserId', async (userId) => ({
      userId,
      preferredSenders: userId === 1 ? ['vip@secret.com'] : [],
      priorityKeywords: [],
      spamKeywords: [],
      updatedAt: null
    }));
    mock.method(gmailTokenRepository, 'hasToken', async (userId) => userId === 1);
    mock.method(notificationRepository, 'findByUserId', async (userId) => {
      const items = userId === 1 ? userANotifs : [];
      return { items, total: items.length, limit: 50, offset: 0 };
    });
    mock.method(notificationRepository, 'getSummaryByUserId', async (userId) => ({
      total: userId === 1 ? 1 : 0,
      pending: 0,
      sent: userId === 1 ? 1 : 0,
      delivered: 0,
      read: 0,
      failed: 0,
      skipped: 0
    }));

    const tokenB = jwt.sign({ userId: 2, email: 'b@example.com' }, getJwtSecret(), {
      expiresIn: '1h'
    });

    const prefsB = await fetch(`${baseUrl}/api/preferences`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const prefsBBody = await prefsB.json();
    assert.equal(prefsB.status, 200);
    assert.deepEqual(prefsBBody.data.preferences.preferredSenders, []);

    const notifsB = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const notifsBBody = await notifsB.json();
    assert.equal(notifsB.status, 200);
    assert.equal(notifsBBody.data.total, 0);
    assert.deepEqual(notifsBBody.data.items, []);

    const dashB = await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const dashBBody = await dashB.json();
    assert.equal(dashB.status, 200);
    assert.equal(dashBBody.data.gmailConnected, false);
    assert.equal(dashBBody.data.summary.total, 0);
  });

  it('backend/.env.example includes all required configuration keys without real secrets', () => {
    const envExample = fs.readFileSync(path.resolve(__dirname, '../.env.example'), 'utf8');
    const requiredKeys = [
      'PORT=',
      'CORS_ORIGIN=http://localhost:5173',
      'JWT_SECRET=',
      'DB_HOST=',
      'DB_NAME=',
      'TEST_DB_NAME=',
      'TOKEN_ENCRYPTION_KEY=',
      'GMAIL_STATE_SECRET=',
      'WHATSAPP_VERIFY_TOKEN=',
      'WHATSAPP_APP_SECRET=',
      'MOCK_MODE=true',
      'WHATSAPP_TOKEN=',
      'WHATSAPP_PHONE_NUMBER_ID=',
      'WHATSAPP_API_VERSION=',
      'WHATSAPP_TEMPLATE_NAME=',
      'WHATSAPP_TEMPLATE_LANG=',
      'ENABLE_AUTO_POLL=false'
    ];
    for (const key of requiredKeys) {
      assert.ok(envExample.includes(key), `Missing ${key} in backend/.env.example`);
    }
  });

  it('backend/API.md documents current endpoints and excludes removed Phase 0 routes', () => {
    const apiDoc = fs.readFileSync(path.resolve(__dirname, '../API.md'), 'utf8');
    const currentEndpoints = [
      'GET /api/health',
      'POST /api/auth/register',
      'POST /api/auth/login',
      'GET /api/auth/me',
      'GET /api/preferences',
      'PUT /api/preferences',
      'GET /api/gmail/connect-url',
      'GET /api/gmail/callback',
      'POST /api/emails/check',
      'GET /api/notifications',
      'GET /api/dashboard/summary',
      'GET /api/webhooks/whatsapp',
      'POST /api/webhooks/whatsapp'
    ];
    for (const endpoint of currentEndpoints) {
      assert.ok(apiDoc.includes(endpoint), `Missing ${endpoint} in backend/API.md`);
    }

    assert.equal(apiDoc.includes('/api/settings'), false);
    assert.equal(apiDoc.includes('/api/rules'), false);
    assert.equal(apiDoc.includes('markAsRead'), false);
  });
});

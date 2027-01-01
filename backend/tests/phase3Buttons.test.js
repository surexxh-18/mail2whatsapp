process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const notificationRepository = require('../repositories/notificationRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const gmailService = require('../services/gmailService');
const notificationController = require('../controllers/notificationController');

describe('Phase 3 (Buttons): Unit & HTTP Flow (mocked repos/services)', () => {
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

  beforeEach(() => {
    notificationController.resetTestAlertRateLimit();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('PUT /api/auth/me validates E.164 WhatsApp number and updates profile', async () => {
    const user = {
      id: 1,
      name: 'Old Name',
      email: 'u@example.com',
      whatsappNumber: '+919876543210',
      createdAt: new Date().toISOString()
    };

    mock.method(userRepository, 'findById', async (id) => (id === 1 ? user : null));
    mock.method(userRepository, 'updateProfile', async (id, updates) => {
      if (updates.name !== undefined) user.name = updates.name;
      if (updates.whatsappNumber !== undefined) user.whatsappNumber = updates.whatsappNumber;
      return { ...user };
    });

    const token = jwt.sign({ userId: 1, email: user.email }, getJwtSecret(), { expiresIn: '1h' });

    const invalid = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ whatsappNumber: '12345' })
    });
    assert.equal(invalid.status, 400);

    const ok = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'New Name', whatsappNumber: '+919876500000' })
    });
    const okBody = await ok.json();
    assert.equal(ok.status, 200);
    assert.equal(okBody.data.user.name, 'New Name');
    assert.equal(okBody.data.user.whatsappNumber, '+919876500000');
  });

  it('POST /api/notifications/test enforces 1-per-minute rate limit per user', async () => {
    const user = {
      id: 2,
      name: 'Rate User',
      email: 'rate@example.com',
      whatsappNumber: '+919876543210'
    };
    mock.method(userRepository, 'findById', async (id) => (id === 2 ? user : null));

    const token = jwt.sign({ userId: 2, email: user.email }, getJwtSecret(), { expiresIn: '1h' });

    const first = await fetch(`${baseUrl}/api/notifications/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.data.sent, true);
    assert.match(firstBody.data.waMessageId, /^mock-/);

    // Immediate second request within 60s must return 429
    const second = await fetch(`${baseUrl}/api/notifications/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(second.status, 429);
  });

  it('POST /api/notifications/:id/retry retries only own failed rows and re-fetches email by messageId', async () => {
    const user = {
      id: 3,
      name: 'Retry User',
      email: 'retry@example.com',
      whatsappNumber: '+919876543210'
    };

    const rows = [
      {
        id: 10,
        userId: 3,
        emailId: 'gm_msg_101',
        sender: 'prof.smith@university.edu',
        subject: 'Urgent: Final Project Deadline Extended',
        matchReason: 'Simulated earlier failure',
        status: 'failed',
        waMessageId: null,
        sentAt: null
      },
      {
        id: 11,
        userId: 3,
        emailId: 'gm_msg_104',
        sender: 'billing@vendor.example',
        subject: 'Invoice #9904 payment reminder',
        matchReason: 'Already sent',
        status: 'sent',
        waMessageId: 'mock-1',
        sentAt: new Date().toISOString()
      }
    ];

    mock.method(userRepository, 'findById', async (id) => (id === 3 ? user : null));
    mock.method(gmailTokenRepository, 'findByUserId', async () => ({
      userId: 3,
      refreshToken: 'rt_mock'
    }));
    mock.method(preferenceRepository, 'findByUserId', async () => ({
      userId: 3,
      preferredSenders: ['@university.edu'],
      priorityKeywords: [],
      spamKeywords: []
    }));
    mock.method(notificationRepository, 'findByIdForUser', async (id, userId) =>
      rows.find((r) => r.id === id && r.userId === userId) || null
    );
    mock.method(notificationRepository, 'updateStatusById', async (id, userId, updates) => {
      const target = rows.find((r) => r.id === id && r.userId === userId);
      if (!target) return false;
      Object.assign(target, updates);
      return true;
    });

    let fetchedId = null;
    mock.method(gmailService, 'fetchEmailById', async (u, msgId) => {
      fetchedId = msgId;
      return {
        messageId: msgId,
        sender: 'prof.smith@university.edu',
        subject: 'Urgent: Final Project Deadline Extended',
        body: 'Moved to Friday 5 PM.',
        receivedAt: '2026-12-23T09:00:00.000Z'
      };
    });

    const token = jwt.sign({ userId: 3, email: user.email }, getJwtSecret(), { expiresIn: '1h' });

    // Non-existent or other user's notification -> 404
    const notOwned = await fetch(`${baseUrl}/api/notifications/999/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(notOwned.status, 404);

    // Already-sent notification -> 400
    const alreadySent = await fetch(`${baseUrl}/api/notifications/11/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(alreadySent.status, 400);

    // Failed own notification -> re-fetches email by messageId and marks sent
    const okRetry = await fetch(`${baseUrl}/api/notifications/10/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const okBody = await okRetry.json();
    assert.equal(okRetry.status, 200);
    assert.equal(fetchedId, 'gm_msg_101');
    assert.equal(okBody.data.notification.status, 'sent');
    assert.match(okBody.data.notification.waMessageId, /^mock-/);
  });

  it('DELETE /api/gmail/disconnect revokes and deletes token', async () => {
    const user = { id: 4, name: 'GUser', email: 'g@example.com', whatsappNumber: '+919876543210' };
    let tokenPresent = true;
    let revokedToken = null;

    mock.method(userRepository, 'findById', async (id) => (id === 4 ? user : null));
    mock.method(gmailTokenRepository, 'findByUserId', async () =>
      tokenPresent ? { userId: 4, refreshToken: 'rt_to_revoke' } : null
    );
    mock.method(gmailService, 'revokeToken', async (rt) => {
      revokedToken = rt;
      return { revoked: true };
    });
    mock.method(gmailTokenRepository, 'deleteByUserId', async () => {
      tokenPresent = false;
      return true;
    });

    const token = jwt.sign({ userId: 4, email: user.email }, getJwtSecret(), { expiresIn: '1h' });

    const res = await fetch(`${baseUrl}/api/gmail/disconnect`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.data.disconnected, true);
    assert.equal(body.data.wasConnected, true);
    assert.equal(revokedToken, 'rt_to_revoke');
    assert.equal(tokenPresent, false);
  });

  it('DELETE /api/auth/me requires confirmation and valid password before deleting user', async () => {
    const passwordHash = await bcrypt.hash('Secret123!', 10);
    let userExists = true;

    mock.method(userRepository, 'findById', async (id) =>
      id === 5 && userExists
        ? { id: 5, name: 'Del', email: 'del@example.com', whatsappNumber: '+919876543210' }
        : null
    );
    mock.method(userRepository, 'findRawById', async (id) =>
      id === 5 && userExists
        ? { id: 5, email: 'del@example.com', password_hash: passwordHash }
        : null
    );
    mock.method(userRepository, 'deleteById', async () => {
      userExists = false;
      return true;
    });

    const token = jwt.sign({ userId: 5, email: 'del@example.com' }, getJwtSecret(), {
      expiresIn: '1h'
    });

    // Missing confirm -> 400
    const noConfirm = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'Secret123!' })
    });
    assert.equal(noConfirm.status, 400);

    // Wrong password -> 401
    const badPw = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'WrongPassword', confirm: 'DELETE' })
    });
    assert.equal(badPw.status, 401);
    assert.equal(userExists, true);

    // Valid password + confirm -> 200 & user deleted
    const okDel = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'Secret123!', confirm: 'DELETE' })
    });
    const okBody = await okDel.json();
    assert.equal(okDel.status, 200);
    assert.equal(okBody.data.deleted, true);
    assert.equal(userExists, false);
  });
});

describe('Phase 3 (Buttons): Live MySQL 8 Integration (Test DB)', () => {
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
    notificationController.resetTestAlertRateLimit();
    await db.execute('DELETE FROM users');
  });

  it('runs profile edit, gmail disconnect, failed retry, test alert, and delete account against MySQL', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Buttons DB User',
        email: 'buttons.db@example.com',
        password: 'Password123!',
        whatsappNumber: '+919876543210'
      })
    });
    const { data: regData } = await reg.json();
    const token = regData.token;
    const userId = regData.user.id;

    // 1. PUT /api/auth/me
    const putMe = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ whatsappNumber: '+919998887776' })
    });
    const putBody = await putMe.json();
    assert.equal(putMe.status, 200);
    assert.equal(putBody.data.user.whatsappNumber, '+919998887776');

    // 2. Connect Gmail + create failed notification -> retry it
    await gmailTokenRepository.upsertToken(userId, 'rt_db_mock');
    const pending = await notificationRepository.createPendingIfNew({
      userId,
      emailId: 'gm_msg_101',
      sender: 'prof.smith@university.edu',
      subject: 'Urgent: Final Project Deadline Extended',
      matchReason: 'Initial fail'
    });
    await notificationRepository.updateStatusById(pending.id, userId, { status: 'failed' });

    const retry = await fetch(`${baseUrl}/api/notifications/${pending.id}/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const retryBody = await retry.json();
    assert.equal(retry.status, 200);
    assert.equal(retryBody.data.notification.status, 'sent');

    // 3. Disconnect Gmail
    const disc = await fetch(`${baseUrl}/api/gmail/disconnect`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(disc.status, 200);
    assert.equal(await gmailTokenRepository.hasToken(userId), false);

    // 4. Test Alert
    const testAlert = await fetch(`${baseUrl}/api/notifications/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(testAlert.status, 200);

    // 5. Delete Account + verify token rejected after delete
    const del = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'Password123!', confirm: 'DELETE' })
    });
    assert.equal(del.status, 200);

    const meAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(meAfter.status, 401);
  });
});

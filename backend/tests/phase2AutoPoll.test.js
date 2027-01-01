process.env.NODE_ENV = 'test';
process.env.MOCK_GMAIL = 'true';
process.env.MOCK_MODE = 'true';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const emailProcessor = require('../services/emailProcessor');

function makeToken(userId, email) {
  return jwt.sign({ userId, email }, getJwtSecret(), { expiresIn: '1h' });
}

describe('Phase 2 (Auto-Poll): Overlap Lock, Error Isolation & Failed Send Handling (unit)', () => {
  it('prevents overlapping checkAllUsers runs and isolates per-user errors including expired tokens', async () => {
    let releaseFirst;
    const firstBlocked = new Promise((resolve) => {
      releaseFirst = resolve;
    });

    const fakeDeps = {
      userSettingsRepository: {
        listAutoPollUserIds: async () => [1, 2],
        updateLastCheckedAt: async () => {}
      },
      userRepository: {
        findById: async (id) => ({
          id,
          name: `User ${id}`,
          email: `u${id}@example.com`,
          whatsappNumber: '+919800000001'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({ refreshToken: 'mock_tok', updatedAt: new Date() })
      },
      preferenceRepository: {
        findByUserId: async () => ({
          preferredSenders: ['vip@example.com'],
          priorityKeywords: [],
          spamKeywords: []
        })
      },
      notificationRepository: {
        createPendingIfNew: async () => ({ created: true, id: 100 }),
        updateStatusById: async () => true
      },
      gmailService: {
        fetchNewEmails: async (user) => {
          if (user.id === 1) {
            await firstBlocked;
            throw new Error('Reconnect Gmail: token revoked');
          }
          return [
            {
              messageId: 'm_u2_1',
              sender: 'vip@example.com',
              subject: 'Hello',
              body: 'Body',
              receivedAt: new Date().toISOString()
            }
          ];
        }
      },
      spamFilter: {
        classify: async () => ({ isSpam: false, isPreferred: true, reason: 'Preferred sender' })
      },
      whatsappService: {
        sendAlert: async () => ({ success: true, waMessageId: 'mock-123', error: null })
      }
    };

    const run1Promise = emailProcessor.checkAllUsers(fakeDeps);
    assert.equal(emailProcessor.isPollingRunning(), true);

    const run2 = await emailProcessor.checkAllUsers(fakeDeps);
    assert.equal(run2.skippedOverlap, true);
    assert.equal(run2.usersChecked, 0);

    releaseFirst();
    const run1 = await run1Promise;
    assert.equal(emailProcessor.isPollingRunning(), false);
    assert.equal(run1.skippedOverlap, false);
    assert.equal(run1.usersChecked, 2);
    assert.equal(run1.results[0].needsReconnect, true);
    assert.equal(run1.results[1].sent, 1);
  });

  it('records Twilio/WhatsApp failure as status=failed with reason and never retries automatically', async () => {
    const updates = [];
    let sendCalls = 0;
    let savedOnce = false;

    const deps = {
      userSettingsRepository: {
        updateLastCheckedAt: async () => {}
      },
      userRepository: {
        findById: async () => ({
          id: 9,
          name: 'Fail User',
          email: 'fail@example.com',
          whatsappNumber: '+919800000009'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({ refreshToken: 'tok', updatedAt: new Date() })
      },
      preferenceRepository: {
        findByUserId: async () => ({
          preferredSenders: ['vip@example.com'],
          priorityKeywords: [],
          spamKeywords: []
        })
      },
      notificationRepository: {
        createPendingIfNew: async () => {
          if (savedOnce) return { created: false, id: null };
          savedOnce = true;
          return { created: true, id: 77 };
        },
        updateStatusById: async (id, userId, payload) => {
          updates.push({ id, userId, ...payload });
          return true;
        }
      },
      gmailService: {
        fetchNewEmails: async () => [
          {
            messageId: 'twilio_fail_msg',
            sender: 'vip@example.com',
            subject: 'Alert',
            body: 'Body',
            receivedAt: new Date().toISOString()
          }
        ]
      },
      spamFilter: {
        classify: async () => ({ isSpam: false, isPreferred: true, reason: 'Preferred sender' })
      },
      whatsappService: {
        sendAlert: async () => {
          sendCalls += 1;
          return { success: false, waMessageId: null, error: 'Twilio Sandbox not joined (63015)' };
        }
      }
    };

    const first = await emailProcessor.checkUserEmails(9, deps);
    assert.equal(first.failed, 1);
    assert.equal(first.sent, 0);
    assert.equal(sendCalls, 1);
    assert.equal(updates[0].status, 'failed');
    assert.equal(updates[0].matchReason, 'Twilio Sandbox not joined (63015)');

    // Second check does NOT retry the failed email automatically (deduplicated)
    const second = await emailProcessor.checkUserEmails(9, deps);
    assert.equal(second.failed, 0);
    assert.equal(second.sent, 0);
    assert.equal(sendCalls, 1);
  });
});

describe('Phase 2 (Auto-Poll): Automation API & Live MySQL 8 (Test DB)', () => {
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
    await db.execute('DELETE FROM users');
  });

  it('defaults autoPollEnabled to false, enforces user isolation, and polls only opted-in users', async () => {
    const userA = await userRepository.create({
      name: 'Auto A',
      email: 'auto_a@example.com',
      passwordHash: 'hash_a',
      whatsappNumber: '+919800000111'
    });
    const userB = await userRepository.create({
      name: 'Auto B',
      email: 'auto_b@example.com',
      passwordHash: 'hash_b',
      whatsappNumber: '+919800000222'
    });

    await gmailTokenRepository.upsertToken(userA.id, 'mock_refresh_a');
    await gmailTokenRepository.upsertToken(userB.id, 'mock_refresh_b');
    await preferenceRepository.upsertByUserId(userA.id, {
      preferredSenders: [],
      priorityKeywords: ['urgent'],
      spamKeywords: []
    });
    await preferenceRepository.upsertByUserId(userB.id, {
      preferredSenders: [],
      priorityKeywords: ['urgent'],
      spamKeywords: []
    });

    const tokenA = makeToken(userA.id, userA.email);
    const tokenB = makeToken(userB.id, userB.email);

    // Unauthenticated -> 401
    const unauth = await fetch(`${baseUrl}/api/automation`);
    assert.equal(unauth.status, 401);

    // Defaults OFF for both users
    const getA = await fetch(`${baseUrl}/api/automation`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const getABody = await getA.json();
    assert.equal(getA.status, 200);
    assert.equal(getABody.data.settings.autoPollEnabled, false);
    assert.equal(getABody.data.settings.lastCheckedAt, null);

    // Reject invalid boolean -> 400
    const badPut = await fetch(`${baseUrl}/api/automation`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ autoPollEnabled: 'yes' })
    });
    assert.equal(badPut.status, 400);

    // Enable auto-poll ONLY for user A
    const putA = await fetch(`${baseUrl}/api/automation`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ autoPollEnabled: true })
    });
    const putABody = await putA.json();
    assert.equal(putA.status, 200);
    assert.equal(putABody.data.settings.autoPollEnabled, true);

    // User B stays OFF
    const getB = await fetch(`${baseUrl}/api/automation`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const getBBody = await getB.json();
    assert.equal(getBBody.data.settings.autoPollEnabled, false);

    // Auto-poll checks ONLY user A (MOCK_GMAIL + MOCK_MODE)
    const poll1 = await emailProcessor.checkAllUsers();
    assert.equal(poll1.usersChecked, 1);
    assert.equal(poll1.results[0].userId, userA.id);
    assert.equal(poll1.results[0].sent, 1);

    // last_checked_at saved for user A, still null for user B
    const settingsA = await userSettingsRepository.findByUserId(userA.id);
    const settingsB = await userSettingsRepository.findByUserId(userB.id);
    assert.ok(settingsA.lastCheckedAt);
    assert.equal(settingsB.lastCheckedAt, null);

    // No duplicate send on second poll
    const poll2 = await emailProcessor.checkAllUsers();
    assert.equal(poll2.results[0].sent, 0);
    const notifsA = await notificationRepository.findByUserId(userA.id);
    assert.equal(notifsA.items.length, 4);
    const notifsB = await notificationRepository.findByUserId(userB.id);
    assert.equal(notifsB.items.length, 0);
  });
});

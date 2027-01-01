process.env.NODE_ENV = 'test';
process.env.MOCK_MODE = 'true';
process.env.MOCK_GMAIL = 'true';
process.env.MOCK_AI = 'true';
process.env.MOCK_TELEGRAM = 'true';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const quietHoursService = require('../services/quietHoursService');
const emailProcessor = require('../services/emailProcessor');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');

function makeToken(userId, email) {
  return jwt.sign({ userId, email }, getJwtSecret(), { expiresIn: '1h' });
}

describe('Phase 5 (Quiet Hours): Timezone, Midnight Crossing & Digest Chunking', () => {
  it('handles ranges crossing midnight in Asia/Kolkata (23:00 -> 07:00)', () => {
    // 23:30 IST = 18:00 UTC
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-28T18:00:00Z'), '23:00', '07:00', 'Asia/Kolkata'),
      true
    );
    // 03:00 IST = 21:30 UTC previous day
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-27T21:30:00Z'), '23:00', '07:00', 'Asia/Kolkata'),
      true
    );
    // 07:00 IST = 01:30 UTC (end is exclusive -> allowed)
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-28T01:30:00Z'), '23:00', '07:00', 'Asia/Kolkata'),
      false
    );
    // 12:00 IST = 06:30 UTC
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-28T06:30:00Z'), '23:00', '07:00', 'Asia/Kolkata'),
      false
    );
  });

  it('handles same-day quiet hours and other timezones', () => {
    // 13:30 IST = 08:00 UTC inside 13:00->15:00
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-28T08:00:00Z'), '13:00', '15:00', 'Asia/Kolkata'),
      true
    );
    // 23:30 EST (UTC-5 in Dec) = 04:30 UTC next day
    assert.equal(
      quietHoursService.isWithinQuietHours(new Date('2026-12-28T04:30:00Z'), '23:00', '07:00', 'America/New_York'),
      true
    );
  });

  it('splits long morning digests into multiple chunks within maxChars', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      sender: `sender${i}@example.com`,
      subject: `Update #${i}`,
      urgency: 'MEDIUM',
      summary: 'Detailed summary text '.repeat(6)
    }));
    const chunks = quietHoursService.buildDigestChunks(items, 260);
    assert.ok(chunks.length >= 2);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 260);
    }
  });

  it('keeps held alerts intact (never lost) when morning digest send fails', async () => {
    let markCalled = false;
    const res = await quietHoursService.sendMorningDigestForUser(1, {
      now: new Date('2026-12-28T03:00:00Z'), // 08:30 IST
      userSettingsRepository: {
        findByUserId: async () => ({
          quietEnabled: true,
          quietStart: '23:00',
          quietEnd: '07:00',
          timezone: 'Asia/Kolkata'
        })
      },
      notificationRepository: {
        findHeldForDigest: async () => [
          { id: 1, sender: 'a@b.com', subject: 'Invoice', urgency: 'MEDIUM', summary: 'Pay soon' }
        ],
        markDigestSent: async () => {
          markCalled = true;
        }
      },
      userRepository: {
        findById: async () => ({ id: 1, whatsappNumber: '+919800000001' })
      },
      whatsappService: {
        sendAlert: async () => ({ success: false, waMessageId: null, error: 'Twilio outage' })
      }
    });

    assert.equal(res.failed, true);
    assert.equal(markCalled, false);
  });
});

describe('Phase 5 (Quiet Hours): emailProcessor, Digest Deduplication, Summary & Export (MySQL Test DB)', () => {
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

  it('sends HIGH and empty-urgency immediately, holds MEDIUM/LOW, sends one digest, and exposes held in summary & export', async () => {
    const user = await userRepository.create({
      name: 'Quiet User',
      email: 'quiet@example.com',
      passwordHash: 'hash',
      whatsappNumber: '+919800000555'
    });
    const token = makeToken(user.id, user.email);
    await gmailTokenRepository.upsertToken(user.id, 'mock_tok');
    await preferenceRepository.upsertByUserId(user.id, {
      preferredSenders: ['vip@example.com'],
      priorityKeywords: [],
      spamKeywords: []
    });
    await userSettingsRepository.upsertByUserId(user.id, {
      quietEnabled: true,
      quietStart: '23:00',
      quietEnd: '07:00',
      timezone: 'Asia/Kolkata',
      aiSummaryEnabled: true
    });

    const urgencyMap = {
      qh_high: 'HIGH',
      qh_none: null,
      qh_med: 'MEDIUM',
      qh_low: 'LOW'
    };

    const result = await emailProcessor.checkUserEmails(user.id, {
      now: new Date('2026-12-27T18:30:00Z'), // 00:00 IST (inside quiet hours)
      gmailService: {
        fetchNewEmails: async () => [
          { messageId: 'qh_high', sender: 'vip@example.com', subject: 'Server Down', body: 'Critical', receivedAt: '2026-12-27T18:30:00Z' },
          { messageId: 'qh_none', sender: 'vip@example.com', subject: 'No Urgency', body: 'Fallback', receivedAt: '2026-12-27T18:30:00Z' },
          { messageId: 'qh_med', sender: 'vip@example.com', subject: 'Invoice Due', body: 'Medium', receivedAt: '2026-12-27T18:30:00Z' },
          { messageId: 'qh_low', sender: 'vip@example.com', subject: 'Weekly Note', body: 'Low', receivedAt: '2026-12-27T18:30:00Z' }
        ]
      },
      summaryService: {
        summarize: async (email) => ({
          summary: `Summary: ${email.subject}`,
          urgency: urgencyMap[email.messageId],
          usedAi: Boolean(urgencyMap[email.messageId]),
          error: null
        })
      }
    });

    assert.equal(result.sent, 2); // HIGH + empty urgency
    assert.equal(result.held, 2); // MEDIUM + LOW

    // Verify summary count & CSV export include 'held'
    const sum = await notificationRepository.getSummaryByUserId(user.id);
    assert.equal(sum.held, 2);
    assert.equal(sum.sent, 2);

    const exportRes = await fetch(`${baseUrl}/api/notifications/export?status=held`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(exportRes.status, 200);
    const csv = await exportRes.text();
    assert.ok(csv.includes('Invoice Due'));
    assert.ok(csv.includes('Weekly Note'));
    assert.ok(!csv.includes('Server Down'));

    // During quiet hours, digest is skipped
    const duringQuiet = await quietHoursService.sendMorningDigestForUser(user.id, {
      now: new Date('2026-12-27T20:00:00Z') // 01:30 IST
    });
    assert.equal(duringQuiet.skipped, 'quiet_hours');

    // Outside quiet hours (08:00 IST), sends ONE morning digest
    const morning1 = await quietHoursService.sendMorningDigestForUser(user.id, {
      now: new Date('2026-12-28T02:30:00Z') // 08:00 IST
    });
    assert.equal(morning1.failed, false);
    assert.equal(morning1.heldCount, 2);
    assert.ok(morning1.sentChunks >= 1);

    // Simulating restart: calling again sends NOTHING (digest_sent_at already set!)
    const morning2 = await quietHoursService.sendMorningDigestForUser(user.id, {
      now: new Date('2026-12-28T03:00:00Z') // 08:30 IST
    });
    assert.equal(morning2.skipped, 'none_held');
    assert.equal(morning2.sentChunks, 0);
  });
});

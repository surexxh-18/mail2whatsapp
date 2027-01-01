const { describe, it, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const db = require('../config/db');
const analyticsService = require('../services/analyticsService');
const deliveryLogStore = require('../services/deliveryLogStore');
const processedEmailStore = require('../services/processedEmailStore');
const emailProcessor = require('../services/emailProcessor');
const replySuggester = require('../services/replySuggester');
const userRepository = require('../repositories/userRepository');
const { getJwtSecret } = require('../middleware/auth');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('Analytics Summary, Duplicate Email Alert Guard & Smart Reply Suggestions', () => {
  let tmpDir;

  after(async () => {
    await db.closePool();
  });

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm2w-ana-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('1. GET /api/analytics/summary aggregation & HTTP route', () => {
    it('returns clean empty totals when no logs or notifications exist', async () => {
      const logsFile = path.join(tmpDir, 'empty_logs.json');
      const res = await analyticsService.buildAnalyticsSummary(99, {
        logsFilePath: logsFile,
        notifications: []
      });

      assert.deepEqual(res, {
        daily: [],
        totals: {
          totalScanned: 0,
          totalSpamBlocked: 0,
          totalAlertsSent: 0,
          totalFailed: 0
        },
        priorityBreakdown: { HIGH: 0, MEDIUM: 0, LOW: 0 }
      });
    });

    it('aggregates daily breakdown, totals, and priority counts from populated logs', async () => {
      const logsFile = path.join(tmpDir, 'logs.json');
      deliveryLogStore.recordDeliveryLog(
        {
          userId: 10,
          emailSubject: 'Interview Invite',
          sender: 'hr@acme.com',
          status: 'sent',
          priority: 'HIGH',
          timestamp: '2026-12-27T10:00:00.000Z'
        },
        logsFile
      );
      deliveryLogStore.recordDeliveryLog(
        {
          userId: 10,
          emailSubject: 'Weekly Digest',
          sender: 'news@tech.com',
          status: 'failed',
          priority: 'LOW',
          timestamp: '2026-12-28T09:00:00.000Z'
        },
        logsFile
      );

      const res = await analyticsService.buildAnalyticsSummary(10, {
        logsFilePath: logsFile,
        notifications: []
      });

      assert.equal(res.daily.length, 2);
      assert.deepEqual(res.totals, {
        totalScanned: 2,
        totalSpamBlocked: 0,
        totalAlertsSent: 1,
        totalFailed: 1
      });
      assert.deepEqual(res.priorityBreakdown, { HIGH: 1, MEDIUM: 0, LOW: 1 });
    });

    it('serves GET /api/analytics/summary behind JWT auth', async () => {
      const origFindById = userRepository.findById;
      userRepository.findById = async (id) => ({
        id,
        name: 'Ana User',
        email: 'ana@example.com',
        whatsappNumber: '+919876543210'
      });

      const { server, baseUrl } = await startTestServer();
      try {
        const unauth = await fetch(`${baseUrl}/api/analytics/summary`);
        assert.equal(unauth.status, 401);

        const token = jwt.sign({ userId: 42, email: 'ana@example.com' }, getJwtSecret(), {
          expiresIn: '1h'
        });
        const okRes = await fetch(`${baseUrl}/api/analytics/summary`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(okRes.status, 200);
        const body = await okRes.json();
        assert.equal(body.success, true);
        assert.ok(Array.isArray(body.data.daily));
        assert.ok(body.data.totals);
        assert.ok(body.data.priorityBreakdown);
      } finally {
        userRepository.findById = origFindById;
        server.close();
      }
    });
  });

  describe('2. Duplicate Email Alert Guard', () => {
    it('skips sending to Twilio on second scan for the same Message-ID', async () => {
      const processedFile = path.join(tmpDir, 'processed.json');
      let sendCalls = 0;
      const sampleEmail = {
        messageId: 'msg-dup-001',
        sender: 'hr@college.edu',
        subject: 'Urgent Interview Slot',
        body: 'Please join tomorrow at 10 AM.',
        receivedAt: '2026-12-28T08:00:00.000Z'
      };

      const deps = {
        userRepository: {
          findById: async (id) => ({ id, whatsappNumber: '+919876543210' })
        },
        gmailTokenRepository: {
          findByUserId: async () => ({ refreshToken: 'rtok', updatedAt: null })
        },
        preferenceRepository: {
          findByUserId: async () => ({
            preferredSenders: ['@college.edu'],
            priorityKeywords: [],
            spamKeywords: []
          })
        },
        userSettingsRepository: {
          findByUserId: async () => ({ aiSummaryEnabled: false, quietEnabled: false }),
          updateLastCheckedAt: async () => new Date()
        },
        gmailService: {
          fetchNewEmails: async () => [sampleEmail]
        },
        notificationRepository: {
          createPendingIfNew: async () => ({ created: true, id: 101 }),
          updateStatusById: async () => true
        },
        whatsappService: {
          sendAlert: async () => {
            sendCalls += 1;
            return { success: true, waMessageId: 'SM_123', error: null };
          }
        },
        processedEmailStore,
        processedFilePath: processedFile,
        sendDelayMs: 0
      };

      const first = await emailProcessor.checkUserEmails(7, deps);
      assert.equal(first.sent, 1);
      assert.equal(sendCalls, 1);

      // Second poll returns the same message -> Duplicate Email Alert Guard skips Twilio
      const second = await emailProcessor.checkUserEmails(7, deps);
      assert.equal(second.sent, 0);
      assert.equal(second.skipped, 1);
      assert.equal(sendCalls, 1);
    });
  });

  describe('3. Smart Reply Suggestions', () => {
    it('generates context-aware suggestedReplies for meetings, OTPs, deadlines, and general emails', () => {
      const meetingReplies = replySuggester.generateSuggestedReplies(
        { subject: 'Interview Meeting Invite', body: 'Join Google Meet at 3 PM' },
        { priority: 'HIGH', actionNeeded: 'Join Meeting' }
      );
      assert.equal(meetingReplies.length >= 2, true);
      assert.ok(meetingReplies.some((r) => /meeting/i.test(r)));

      const otpReplies = replySuggester.generateSuggestedReplies(
        { subject: 'Your OTP Verification Code', body: 'Use 123456' },
        { priority: 'HIGH', actionNeeded: 'Verify Now' }
      );
      assert.equal(otpReplies.length >= 2, true);
      assert.ok(otpReplies.some((r) => /verification|request/i.test(r)));

      const urgentReplies = replySuggester.generateSuggestedReplies(
        { subject: 'Server Alert', body: 'Check production logs ASAP' },
        { priority: 'HIGH', actionNeeded: 'Reply Required' }
      );
      assert.equal(urgentReplies.length >= 2, true);
      assert.ok(urgentReplies.some((r) => /get back to you/i.test(r)));
    });
  });
});
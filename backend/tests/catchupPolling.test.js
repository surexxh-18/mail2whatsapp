const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const gmailService = require('../services/gmailService');
const emailProcessor = require('../services/emailProcessor');

describe('Catch-up polling (resume from last_checked_at with 2-minute overlap)', () => {
  let savedMockGmail;

  beforeEach(() => {
    savedMockGmail = process.env.MOCK_GMAIL;
    process.env.MOCK_GMAIL = 'false';
  });

  afterEach(() => {
    if (savedMockGmail === undefined) delete process.env.MOCK_GMAIL;
    else process.env.MOCK_GMAIL = savedMockGmail;
  });

  it('gmailService.fetchNewEmails queries after:(last_checked_at - 120s) and clamps to connectedAt', async () => {
    const connectedAt = '2027-01-01T08:00:00.000Z';
    const lastCheckedAt = '2027-01-01T10:00:00.000Z';
    const expectedAfterSec = Math.floor(
      (new Date(lastCheckedAt).getTime() - gmailService.CATCHUP_OVERLAP_MS) / 1000
    );

    const queries = [];
    const fakeOAuth = { setCredentials: () => {} };
    const fakeGmail = {
      users: {
        messages: {
          list: async (params) => {
            queries.push(params.q);
            return { data: { messages: [] } };
          },
          get: async () => ({ data: null })
        }
      }
    };

    await gmailService.fetchNewEmails(
      { id: 1, refreshToken: 'rt_1', connectedAt, lastCheckedAt },
      { oauth2Client: fakeOAuth, gmailClient: fakeGmail }
    );
    assert.equal(queries[0], `in:inbox is:unread after:${expectedAfterSec}`);

    // If lastCheckedAt - 2min is earlier than connectedAt, clamp to connectedAt
    const nearConnect = '2027-01-01T08:00:30.000Z';
    const expectedConnectedSec = Math.floor(new Date(connectedAt).getTime() / 1000);
    await gmailService.fetchNewEmails(
      { id: 1, refreshToken: 'rt_1', connectedAt, lastCheckedAt: nearConnect },
      { oauth2Client: fakeOAuth, gmailClient: fakeGmail }
    );
    assert.equal(queries[1], `in:inbox is:unread after:${expectedConnectedSec}`);
  });

  it('fetches missed downtime emails, skips duplicates from overlap window, and updates last_checked_at only after batch succeeds', async () => {
    const prevLastChecked = '2027-01-01T09:00:00.000Z';
    const pollTime = new Date('2027-01-01T11:00:00.000Z');
    const seenIds = new Set(['msg_overlap_already_done']);
    const events = [];
    let capturedUserForFetch = null;
    let updatedLastChecked = null;
    const sentSubjects = [];

    const deps = {
      now: () => pollTime,
      userRepository: {
        findById: async (id) => ({
          id,
          name: 'Catchup User',
          email: 'user@example.com',
          whatsappNumber: '+919876543210'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({
          refreshToken: 'mock_rt',
          updatedAt: '2027-01-01T07:00:00.000Z'
        })
      },
      preferenceRepository: {
        findByUserId: async () => ({
          preferredSenders: ['boss@company.example'],
          priorityKeywords: [],
          spamKeywords: []
        })
      },
      userSettingsRepository: {
        findByUserId: async () => ({
          aiSummaryEnabled: false,
          quietEnabled: false,
          fallbackEnabled: false,
          telegramChatId: null,
          lastCheckedAt: prevLastChecked
        }),
        updateLastCheckedAt: async (_userId, ts) => {
          events.push('updateLastCheckedAt');
          updatedLastChecked = ts;
        }
      },
      gmailService: {
        fetchNewEmails: async (u) => {
          capturedUserForFetch = u;
          events.push('fetchNewEmails');
          return [
            {
              messageId: 'msg_overlap_already_done',
              sender: 'boss@company.example',
              subject: 'Already sent before downtime',
              body: 'Boundary duplicate email'
            },
            {
              messageId: 'msg_missed_during_downtime',
              sender: 'boss@company.example',
              subject: 'Urgent update during downtime',
              body: 'Please review right away'
            }
          ];
        }
      },
      notificationRepository: {
        createPendingIfNew: async ({ emailId }) => {
          if (seenIds.has(emailId)) {
            return { created: false, id: null };
          }
          seenIds.add(emailId);
          events.push(`pending:${emailId}`);
          return { created: true, id: 101 };
        },
        updateStatusById: async (_id, _uid, payload) => {
          events.push(`status:${payload.status}`);
        }
      },
      whatsappService: {
        sendAlert: async (_phone, email) => {
          events.push('sendAlert');
          sentSubjects.push(email.subject);
          return { success: true, waMessageId: 'wa_catchup_1' };
        }
      },
      sendDelayMs: 0
    };

    const summary = await emailProcessor.checkUserEmails(55, deps);

    assert.equal(capturedUserForFetch.lastCheckedAt, prevLastChecked);
    assert.equal(summary.fetched, 2);
    assert.equal(summary.sent, 1);
    assert.deepEqual(sentSubjects, ['Urgent update during downtime']);
    assert.equal(updatedLastChecked.toISOString(), pollTime.toISOString());
    // updateLastCheckedAt MUST run strictly AFTER sendAlert and status update
    assert.ok(events.indexOf('sendAlert') < events.indexOf('updateLastCheckedAt'));
    assert.ok(events.indexOf('status:sent') < events.indexOf('updateLastCheckedAt'));
  });

  it('does NOT update last_checked_at when processing fails midway', async () => {
    let updatedCount = 0;

    const deps = {
      userRepository: {
        findById: async (id) => ({
          id,
          name: 'Fail User',
          email: 'fail@example.com',
          whatsappNumber: '+919876543210'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({
          refreshToken: 'mock_rt',
          updatedAt: '2027-01-01T07:00:00.000Z'
        })
      },
      preferenceRepository: {
        findByUserId: async () => ({
          preferredSenders: [],
          priorityKeywords: [],
          spamKeywords: []
        })
      },
      userSettingsRepository: {
        findByUserId: async () => ({
          aiSummaryEnabled: false,
          quietEnabled: false,
          lastCheckedAt: '2027-01-01T09:00:00.000Z'
        }),
        updateLastCheckedAt: async () => {
          updatedCount += 1;
        }
      },
      gmailService: {
        fetchNewEmails: async () => [
          {
            messageId: 'msg_boom',
            sender: 'a@example.com',
            subject: 'Mid-batch DB error',
            body: 'test'
          }
        ]
      },
      notificationRepository: {
        createPendingIfNew: async () => {
          throw new Error('Simulated DB error mid-batch');
        }
      },
      sendDelayMs: 0
    };

    await assert.rejects(() => emailProcessor.checkUserEmails(56, deps), /Simulated DB error/);
    assert.equal(updatedCount, 0);
  });
});

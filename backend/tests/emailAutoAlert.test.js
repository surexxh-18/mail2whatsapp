const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const emailProcessor = require('../services/emailProcessor');

function buildMockDeps({
  emails,
  preferences = { preferredSenders: [], priorityKeywords: [], spamKeywords: [] },
  aiSummaryEnabled = false,
  aiUrgencyById = {},
  personalWaConnected = false,
  roles = [],
  rules = []
}) {
  const updates = [];
  const sentEmails = [];
  let nextId = 1;

  return {
    updates,
    sentEmails,
    deps: {
      userRepository: {
        findById: async (id) => ({
          id,
          name: 'Auto Alert User',
          email: 'user@example.com',
          whatsappNumber: '+919876543210'
        })
      },
      gmailTokenRepository: {
        findByUserId: async () => ({
          refreshToken: 'mock_refresh',
          updatedAt: '2026-12-30T00:00:00.000Z'
        })
      },
      preferenceRepository: {
        findByUserId: async () => preferences
      },
      userSettingsRepository: {
        findByUserId: async () => ({
          aiSummaryEnabled,
          quietEnabled: false,
          fallbackEnabled: false,
          telegramChatId: null
        }),
        updateLastCheckedAt: async () => {}
      },
      gmailService: {
        fetchNewEmails: async () => emails
      },
      notificationRepository: {
        createPendingIfNew: async () => ({ created: true, id: nextId++ }),
        updateStatusById: async (id, _userId, payload) => {
          updates.push({ id, ...payload });
        }
      },
      summaryService: {
        summarize: async (email) => ({
          summary: `Summary for ${email.subject}`,
          urgency: aiUrgencyById[email.messageId] || 'MEDIUM',
          usedAi: true,
          error: null
        })
      },
      whatsappWebService: {
        isConnected: () => personalWaConnected,
        sendPersonalAlert: async (_userId, email) => {
          sentEmails.push({ channel: 'personal_wa', subject: email.subject });
          return { success: true, waMessageId: `wa_${sentEmails.length}` };
        }
      },
      whatsappService: {
        sendAlert: async (_phone, email) => {
          sentEmails.push({ channel: 'twilio', subject: email.subject });
          return { success: true, waMessageId: `tw_${sentEmails.length}` };
        }
      },
      routingRepository: {
        listRoles: async () => roles,
        listRules: async () => rules
      },
      sendDelayMs: 0
    }
  };
}

describe('emailProcessor: auto-alert for unmatched non-spam emails', () => {
  it('auto-alerts HIGH urgency from AI without explicit preference match, while skipping spam, newsletters, and MEDIUM mail', async () => {
    const { deps, updates, sentEmails } = buildMockDeps({
      aiSummaryEnabled: true,
      aiUrgencyById: {
        m_ai_high: 'HIGH',
        m_ai_med: 'MEDIUM'
      },
      personalWaConnected: false,
      emails: [
        {
          messageId: 'm_spam',
          sender: 'scam@bad.example',
          subject: 'URGENT lottery cash prize winner!',
          body: 'Claim your free money now!'
        },
        {
          messageId: 'm_newsletter',
          sender: 'newsletter@digest.example',
          subject: 'Weekly Tech Roundup',
          body: 'Click unsubscribe to opt out.'
        },
        {
          messageId: 'm_noreply',
          sender: 'noreply@service.example',
          subject: 'Routine notice',
          body: 'Automated status update.'
        },
        {
          messageId: 'm_ai_high',
          sender: 'manager@company.example',
          subject: 'Please call me back',
          body: 'Need your approval before the client call.'
        },
        {
          messageId: 'm_ai_med',
          sender: 'colleague@company.example',
          subject: 'Lunch later?',
          body: 'Let me know if you are free around 1 PM.'
        }
      ]
    });

    const summary = await emailProcessor.checkUserEmails(42, deps);

    assert.equal(summary.spam, 1);
    assert.equal(summary.sent, 1);
    assert.equal(summary.skipped, 3);
    assert.equal(summary.failed, 0);
    assert.equal(sentEmails.length, 1);

    const aiHighUpdate = updates.find((u) => u.id === 4);
    assert.equal(aiHighUpdate.status, 'sent');
    assert.equal(aiHighUpdate.matchReason, 'High urgency (auto-alert)');

    const medUpdate = updates.find((u) => u.id === 5);
    assert.equal(medUpdate.status, 'skipped');
  });

  it('auto-alerts HIGH keyword urgency when AI summary is disabled', async () => {
    const { deps, updates } = buildMockDeps({
      aiSummaryEnabled: false,
      personalWaConnected: false,
      emails: [
        {
          messageId: 'm_kw_high',
          sender: 'hr@acme.example',
          subject: 'Interview slot confirmation',
          body: 'Are you available tomorrow at 11 AM?'
        }
      ]
    });

    const summary = await emailProcessor.checkUserEmails(43, deps);
    assert.equal(summary.sent, 1);
    assert.equal(summary.skipped, 0);
    assert.equal(updates[0].status, 'sent');
    assert.equal(updates[0].matchReason, 'High urgency (auto-alert)');
  });

  it('auto-alerts genuine personal emails when Personal WhatsApp is connected, still blocking spam and newsletters', async () => {
    const { deps, updates, sentEmails } = buildMockDeps({
      personalWaConnected: true,
      emails: [
        {
          messageId: 'p_spam',
          sender: 'lotto@bad.example',
          subject: 'You won a cash prize!',
          body: 'Free money lottery winner.'
        },
        {
          messageId: 'p_news',
          sender: 'weekly@tech.example',
          subject: 'Weekly newsletter digest',
          body: 'Top links. Unsubscribe anytime.'
        },
        {
          messageId: 'p_personal',
          sender: 'friend@gmail.com',
          subject: 'Reaching home by 6 PM',
          body: 'Hey, are we still grabbing coffee today?'
        }
      ]
    });

    const summary = await emailProcessor.checkUserEmails(99, deps);

    assert.equal(summary.spam, 1);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.sent, 1);
    assert.equal(sentEmails[0].channel, 'personal_wa');
    assert.equal(updates[2].matchReason, 'Personal inbox (auto-alert)');
  });

  it('auto-alerts genuine personal emails when a Default role is enabled and respects explicit routing rules', async () => {
    const roles = [
      { id: 1, roleName: 'Personal', whatsappNumber: '+919999900001', isDefault: true, enabled: true },
      { id: 2, roleName: 'HR', whatsappNumber: '+919999900002', isDefault: false, enabled: true }
    ];
    const rules = [
      { id: 10, roleId: 2, matchType: 'keyword', matchValue: 'leave', priorityOrder: 1, enabled: true }
    ];

    const { deps, updates } = buildMockDeps({
      roles,
      rules,
      emails: [
        {
          messageId: 'r_personal',
          sender: 'alex@gmail.com',
          subject: 'Dinner plan',
          body: 'Can we talk later tonight?'
        },
        {
          messageId: 'r_hr',
          sender: 'employee@company.example',
          subject: 'Leave request',
          body: 'Requesting leave on Friday.'
        }
      ]
    });

    const summary = await emailProcessor.checkUserEmails(7, deps);

    assert.equal(summary.sent, 2);
    assert.equal(summary.skipped, 0);
    assert.equal(updates[0].matchReason, 'Personal inbox (auto-alert)');
    assert.equal(updates[0].matchedRole, 'Personal');
    assert.equal(updates[1].matchReason, 'Routing rule matched');
    assert.equal(updates[1].matchedRole, 'HR');
  });
});

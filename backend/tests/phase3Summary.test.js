process.env.NODE_ENV = 'test';
process.env.MOCK_AI = 'true';
process.env.MOCK_GMAIL = 'true';
process.env.MOCK_MODE = 'true';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../config/db');
const summaryService = require('../services/summaryService');
const emailProcessor = require('../services/emailProcessor');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');

describe('Phase 3 (AI Summary): summaryService unit tests', () => {
  it('MOCK_AI=true returns 1-2 line summary and valid urgency without network calls', async () => {
    const res = await summaryService.summarize({
      sender: 'boss@company.com',
      subject: 'Urgent deadline today',
      body: 'Please deploy the hotfix before 5 PM IST.'
    });
    assert.equal(res.usedAi, true);
    assert.equal(res.urgency, 'HIGH');
    assert.ok(res.summary.includes('Urgent deadline today'));
    assert.equal(res.error, null);
  });

  it('sends ONLY sender, subject, and first 2000 characters of body to Gemini', () => {
    const longBody = 'A'.repeat(2500) + 'TAIL_SHOULD_NOT_BE_SENT';
    const payload = summaryService.buildPayload({
      sender: 'alerts@vendor.com',
      subject: 'Status update',
      body: longBody,
      extraSecretHeader: 'MUST_NOT_LEAK'
    });

    const userText = payload.contents[0].parts[0].text;
    assert.ok(!userText.includes('TAIL_SHOULD_NOT_BE_SENT'));
    assert.ok(!userText.includes('MUST_NOT_LEAK'));
    const jsonMatch = userText.match(/\{[\s\S]*\}$/);
    const parsed = JSON.parse(jsonMatch[0]);
    assert.deepEqual(Object.keys(parsed).sort(), ['body', 'sender', 'subject']);
    assert.equal(parsed.body.length, 2000);
  });

  it('validates Gemini JSON output and falls back to original snippet with urgency=null on error or timeout', async () => {
    const prevMockAi = process.env.MOCK_AI;
    const prevKey = process.env.GEMINI_API_KEY;
    const prevFetch = global.fetch;

    try {
      process.env.MOCK_AI = 'false';
      process.env.GEMINI_API_KEY = 'fake-test-key';

      // 1. Valid Gemini JSON response
      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ summary: 'Payment due tomorrow.', urgency: 'MEDIUM' }) }]
              }
            }
          ]
        })
      });
      const ok = await summaryService.summarize({
        sender: 'billing@acme.com',
        subject: 'Invoice',
        body: 'Original body text'
      });
      assert.equal(ok.usedAi, true);
      assert.equal(ok.summary, 'Payment due tomorrow.');
      assert.equal(ok.urgency, 'MEDIUM');

      // 2. Invalid urgency -> fallback to original snippet with urgency null
      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ summary: 'Bad output', urgency: 'EXTREME' }) }]
              }
            }
          ]
        })
      });
      const bad = await summaryService.summarize({
        sender: 'a@b.com',
        subject: 'Hi',
        body: 'Fallback snippet text'
      });
      assert.equal(bad.usedAi, false);
      assert.equal(bad.summary, 'Fallback snippet text');
      assert.equal(bad.urgency, null);

      // 3. Timeout / network failure -> fallback
      global.fetch = async () => {
        throw new Error('The operation was aborted due to timeout');
      };
      const timeout = await summaryService.summarize({
        sender: 'a@b.com',
        subject: 'Hi',
        body: 'Original snippet on timeout'
      });
      assert.equal(timeout.usedAi, false);
      assert.equal(timeout.summary, 'Original snippet on timeout');
      assert.equal(timeout.urgency, null);
    } finally {
      process.env.MOCK_AI = prevMockAi;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      global.fetch = prevFetch;
    }
  });
});

describe('Phase 3 (AI Summary): Integration with emailProcessor & MySQL Test DB', () => {
  before(async () => {
    await db.setupTestDatabase();
  });

  after(async () => {
    await db.closePool();
  });

  beforeEach(async () => {
    await db.execute('DELETE FROM users');
  });

  it('calls AI summary only when enabled and only for preferred non-spam mail, saving summary and urgency', async () => {
    const user = await userRepository.create({
      name: 'AI User',
      email: 'ai_user@example.com',
      passwordHash: 'hash',
      whatsappNumber: '+919800000333'
    });
    await gmailTokenRepository.upsertToken(user.id, 'mock_tok');
    await preferenceRepository.upsertByUserId(user.id, {
      preferredSenders: [],
      priorityKeywords: ['urgent'],
      spamKeywords: []
    });
    await userSettingsRepository.upsertByUserId(user.id, { aiSummaryEnabled: true });

    let aiCalls = 0;
    const result = await emailProcessor.checkUserEmails(user.id, {
      summaryService: {
        summarize: async (email) => {
          aiCalls += 1;
          return summaryService.summarize(email);
        }
      }
    });

    assert.equal(result.fetched, 4);
    assert.equal(result.sent, 1);
    assert.equal(aiCalls, 1); // Only the 1 preferred non-spam email!

    const rows = await notificationRepository.findByUserId(user.id, { status: 'sent' });
    assert.equal(rows.items.length, 1);
    assert.ok(rows.items[0].summary);
    assert.equal(rows.items[0].urgency, 'HIGH');
  });
});

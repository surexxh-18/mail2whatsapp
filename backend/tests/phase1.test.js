const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../app');
const gmailService = require('../services/gmailService');
const spamFilter = require('../services/spamFilter');
const whatsappService = require('../services/whatsappService');
const emailProcessor = require('../services/emailProcessor');

let server;
let baseUrl;

describe('Phase 1: Structure, Express 5 App & Teammate Contracts', () => {
  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    emailProcessor.stopPolling();
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns { success: true, data } and unknown routes return 404', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');

    const missing = await fetch(`${baseUrl}/api/nonexistent`);
    const missingBody = await missing.json();
    assert.equal(missing.status, 404);
    assert.equal(missingBody.success, false);
    assert.equal(missingBody.error.code, 'NOT_FOUND');
  });

  it('Protected routes enforce JWT auth and reject requests without Bearer token', async () => {
    const protectedEndpoints = [
      ['GET', '/api/auth/me'],
      ['GET', '/api/preferences'],
      ['GET', '/api/gmail/connect-url'],
      ['POST', '/api/emails/check'],
      ['GET', '/api/notifications'],
      ['GET', '/api/dashboard/summary']
    ];

    for (const [method, path] of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      const body = await res.json();
      assert.equal(res.status, 401, `Expected 401 for ${method} ${path}`);
      assert.equal(body.success, false);
    }
  });

  it('gmailService exposes getAuthUrl, handleCallback, fetchNewEmails (and no markAsRead)', async () => {
    assert.equal(gmailService.markAsRead, undefined);

    const prevMockGmail = process.env.MOCK_GMAIL;
    process.env.MOCK_GMAIL = 'true';
    try {
      const url = await gmailService.getAuthUrl(1, 'signed_state_123');
      assert.match(url, /^https:\/\/accounts\.google\.com/);
      assert.match(url, /state=signed_state_123/);

      const cb = await gmailService.handleCallback('sample_code');
      assert.ok(cb.refreshToken);

      const emails = await gmailService.fetchNewEmails({ id: 1 });
      assert.ok(Array.isArray(emails));
      assert.ok(emails.length > 0);
      for (const email of emails) {
        assert.ok(email.messageId);
        assert.ok(email.sender);
        assert.ok(email.subject);
        assert.ok('body' in email);
        assert.ok(email.receivedAt);
      }
    } finally {
      if (prevMockGmail === undefined) delete process.env.MOCK_GMAIL;
      else process.env.MOCK_GMAIL = prevMockGmail;
    }
  });

  it('spamFilter.classify identifies spam, preferred, and non-preferred emails', async () => {
    const preferences = {
      preferredSenders: ['@university.edu'],
      priorityKeywords: ['invoice'],
      spamKeywords: ['casino']
    };

    const spam = await spamFilter.classify(
      { sender: 'ads@bad.com', subject: 'Win at our casino', body: 'Free money!' },
      preferences
    );
    assert.equal(spam.isSpam, true);
    assert.equal(spam.isPreferred, false);

    const preferred = await spamFilter.classify(
      { sender: 'prof@university.edu', subject: 'Exam tomorrow', body: 'Room 101' },
      preferences
    );
    assert.equal(preferred.isSpam, false);
    assert.equal(preferred.isPreferred, true);

    const other = await spamFilter.classify(
      { sender: 'news@digest.example', subject: 'Weekly update', body: 'Hello' },
      preferences
    );
    assert.equal(other.isSpam, false);
    assert.equal(other.isPreferred, false);
  });

  it('whatsappService.sendAlert formats and validates phone numbers', async () => {
    const prevMockMode = process.env.MOCK_MODE;
    process.env.MOCK_MODE = 'true';
    try {
      const bad = await whatsappService.sendAlert('12345', {
        sender: 'a@b.com',
        subject: 'Hi',
        body: 'Body'
      });
      assert.equal(bad.success, false);
      assert.equal(bad.waMessageId, null);
      assert.ok(bad.error);

      const ok = await whatsappService.sendAlert('+15551234567', {
        sender: 'prof@university.edu',
        subject: 'Deadline',
        body: 'Submit by Friday'
      });
      assert.equal(ok.success, true);
      assert.ok(ok.waMessageId);
      assert.equal(ok.error, null);
    } finally {
      if (prevMockMode === undefined) delete process.env.MOCK_MODE;
      else process.env.MOCK_MODE = prevMockMode;
    }
  });
});

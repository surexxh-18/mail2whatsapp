const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const spamFilter = require('../services/spamFilter');
const whitelistStore = require('../services/whitelistStore');
const priorityTagger = require('../services/priorityTagger');
const whatsappService = require('../services/whatsappService');
const deliveryLogStore = require('../services/deliveryLogStore');

describe('Upgrade Features: Whitelist, Priority Tagger, Twilio Wrapper & Delivery Logs', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm2w-upgrade-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('1. Spam Filter + Whitelist Bypass', () => {
    it('bypasses spam detection when sender or keyword is whitelisted', async () => {
      const wlFile = path.join(tmpDir, 'whitelist.json');
      const senderRule = whitelistStore.addRule(
        { userId: 7, type: 'sender', value: '@college.edu' },
        { filePath: wlFile }
      );
      const kwRule = whitelistStore.addRule(
        { userId: 7, type: 'keyword', value: 'interview' },
        { filePath: wlFile }
      );

      const rules = whitelistStore.listRules({ userId: 7, filePath: wlFile });
      assert.equal(rules.length, 2);

      // Email contains a spam keyword ("lottery") AND matches sender whitelist -> whitelist wins
      const bySender = await spamFilter.classify(
        {
          sender: 'placements@college.edu',
          subject: 'Campus lottery winner notice',
          body: 'Please report to placement cell.'
        },
        { preferredSenders: [], priorityKeywords: [], spamKeywords: ['lottery'] },
        rules
      );
      assert.equal(bySender.isSpam, false);
      assert.equal(bySender.isPreferred, true);
      assert.equal(bySender.isWhitelisted, true);
      assert.match(bySender.reason, /Whitelisted sender/i);

      // Keyword whitelist bypasses spam too
      const byKeyword = await spamFilter.classify(
        {
          sender: 'hr@acme.com',
          subject: 'Interview schedule (ACT NOW!)',
          body: 'Your interview is confirmed.'
        },
        { preferredSenders: [], priorityKeywords: [], spamKeywords: [] },
        rules
      );
      assert.equal(byKeyword.isSpam, false);
      assert.equal(byKeyword.isPreferred, true);
      assert.equal(byKeyword.isWhitelisted, true);

      assert.equal(whitelistStore.removeRule(senderRule.id, { userId: 7, filePath: wlFile }), true);
      assert.equal(whitelistStore.removeRule(kwRule.id, { userId: 7, filePath: wlFile }), true);
      assert.equal(whitelistStore.listRules({ userId: 7, filePath: wlFile }).length, 0);
    });
  });

  describe('2. Priority Tagging & actionNeeded Extraction', () => {
    it('classifies HIGH, MEDIUM, and LOW priority and extracts actionNeeded', () => {
      const highOtp = priorityTagger.tagEmailPriority({
        sender: 'security@bank.example',
        subject: 'Your OTP verification code',
        body: 'Use OTP 123456 to verify now.'
      });
      assert.equal(highOtp.priority, 'HIGH');
      assert.equal(highOtp.actionNeeded, 'Verify Now');

      const highMeeting = priorityTagger.tagEmailPriority({
        sender: 'hr@company.example',
        subject: 'Interview Meeting Invite',
        body: 'Join Google Meet tomorrow at 10 AM.'
      });
      assert.equal(highMeeting.priority, 'HIGH');
      assert.equal(highMeeting.actionNeeded, 'Join Meeting');

      const lowNewsletter = priorityTagger.tagEmailPriority({
        sender: 'digest@news.example',
        subject: 'Weekly Tech Newsletter #42',
        body: 'FYI roundup of articles.'
      });
      assert.equal(lowNewsletter.priority, 'LOW');
      assert.equal(lowNewsletter.actionNeeded, 'Read Only');

      const mediumNormal = priorityTagger.tagEmailPriority({
        sender: 'teammate@office.example',
        subject: 'Updated project notes',
        body: 'Sharing the latest document link.'
      });
      assert.equal(mediumNormal.priority, 'MEDIUM');
      assert.equal(mediumNormal.actionNeeded, 'Read Only');

      const whitelistedMedium = priorityTagger.tagEmailPriority(
        {
          sender: 'dean@college.edu',
          subject: 'General circular',
          body: 'Please reply with your roll number.'
        },
        { isWhitelisted: true }
      );
      assert.equal(whitelistedMedium.priority, 'HIGH');
      assert.equal(whitelistedMedium.actionNeeded, 'Reply Required');

      const structured = priorityTagger.buildStructuredSummary(
        { sender: 'dean@college.edu', subject: 'Circular', body: 'Hello' },
        { summary: 'Short summary.', priority: 'HIGH', actionNeeded: 'Reply Required' }
      );
      assert.deepEqual(structured, {
        from: 'dean@college.edu',
        subject: 'Circular',
        priority: 'HIGH',
        summary: 'Short summary.',
        actionNeeded: 'Reply Required'
      });
    });
  });

  describe('3. Twilio Service Wrapper & Delivery Log Fallback', () => {
    const origFetch = global.fetch;
    const savedEnv = {};
    const keys = [
      'MOCK_MODE',
      'WHATSAPP_PROVIDER',
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_WHATSAPP_FROM',
      'TWILIO_CONTENT_SID'
    ];

    beforeEach(() => {
      for (const k of keys) savedEnv[k] = process.env[k];
      process.env.MOCK_MODE = 'false';
      process.env.WHATSAPP_PROVIDER = 'twilio';
      process.env.TWILIO_ACCOUNT_SID = 'AC00000000000000000000000000000000';
      process.env.TWILIO_AUTH_TOKEN = 'test_token_value';
      process.env.TWILIO_WHATSAPP_FROM = 'whatsapp:+14155238886';
    });

    afterEach(() => {
      global.fetch = origFetch;
      for (const k of keys) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
    });

    it('sends ContentSid template payload when TWILIO_CONTENT_SID is configured', async () => {
      process.env.TWILIO_CONTENT_SID = 'HX1234567890abcdef';
      let capturedBody = '';

      global.fetch = async (_url, opts) => {
        capturedBody = opts.body;
        return {
          ok: true,
          status: 201,
          json: async () => ({ sid: 'SM_TEMPLATE_OK' })
        };
      };

      const res = await whatsappService.sendAlert('+919876543210', {
        sender: 'hr@college.edu',
        subject: 'Interview Call',
        body: 'Join tomorrow at 10 AM.'
      });

      assert.equal(res.success, true);
      assert.equal(res.waMessageId, 'SM_TEMPLATE_OK');
      const params = new URLSearchParams(capturedBody);
      assert.equal(params.get('ContentSid'), 'HX1234567890abcdef');
      assert.ok(params.get('ContentVariables'));
    });

    it('returns safe error on Twilio failure and records fallback delivery log', async () => {
      delete process.env.TWILIO_CONTENT_SID;
      global.fetch = async () => ({
        ok: false,
        status: 429,
        json: async () => ({ code: 63016, message: 'ContentSid Required' })
      });

      const res = await whatsappService.sendAlert('+919876543210', {
        sender: 'alerts@vendor.example',
        subject: 'Urgent Invoice',
        body: 'Pay today.'
      });

      assert.equal(res.success, false);
      assert.equal(res.waMessageId, null);
      assert.match(res.error, /ContentSid Required/);

      const logFile = path.join(tmpDir, 'deliveryLogs.json');
      const entry = deliveryLogStore.recordDeliveryLog(
        {
          userId: 5,
          emailSubject: 'Urgent Invoice',
          sender: 'alerts@vendor.example',
          twilioSid: null,
          status: 'failed',
          errorMessage: res.error,
          priority: 'HIGH',
          actionNeeded: 'Action Required'
        },
        logFile
      );

      const list = deliveryLogStore.listDeliveryLogs({ userId: 5, filePath: logFile });
      assert.equal(list.length, 1);
      assert.equal(list[0].id, entry.id);
      assert.equal(list[0].status, 'failed');
    });
  });
});
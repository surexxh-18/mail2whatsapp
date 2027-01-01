const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const whatsappService = require('../services/whatsappService');

const ENV_KEYS = [
  'MOCK_MODE',
  'WHATSAPP_PROVIDER',
  'WHATSAPP_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_API_VERSION',
  'WHATSAPP_TEMPLATE_NAME',
  'WHATSAPP_TEMPLATE_LANG',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_WHATSAPP_FROM'
];

describe('whatsappService (Meta Cloud API + MOCK_MODE)', () => {
  let savedEnv = {};
  let originalFetch;

  beforeEach(() => {
    savedEnv = {};
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
    }
    originalFetch = global.fetch;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    global.fetch = originalFetch;
  });

  it('clean() collapses whitespace, trims, slices to max, and falls back to "-"', () => {
    assert.equal(whatsappService.clean('  hello   world \n test ', 50), 'hello world test');
    assert.equal(whatsappService.clean('abcdefghij', 5), 'abcde');
    assert.equal(whatsappService.clean('   \t\n ', 20), '-');
    assert.equal(whatsappService.clean('', 10), '-');
    assert.equal(whatsappService.clean(null, 10), '-');
  });

  it('MOCK_MODE=true returns mock waMessageId without calling fetch', async () => {
    process.env.MOCK_MODE = 'true';
    let fetchCalled = false;
    global.fetch = async () => {
      fetchCalled = true;
      throw new Error('fetch should not be called in MOCK_MODE');
    };

    const result = await whatsappService.sendAlert('+919876543210', {
      sender: 'prof@university.edu',
      subject: 'Urgent exam notice',
      body: 'Exam starts at 9 AM.',
      receivedAt: '2026-12-24T09:30:00.000Z'
    });

    assert.equal(fetchCalled, false);
    assert.equal(result.success, true);
    assert.match(result.waMessageId, /^mock-\d+$/);
    assert.equal(result.error, null);
  });

  it('Live mode sends POST to Meta Graph API with expected template parameters', async () => {
    process.env.MOCK_MODE = 'false';
    process.env.WHATSAPP_TOKEN = 'test-token-value';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
    process.env.WHATSAPP_API_VERSION = 'v21.0';
    process.env.WHATSAPP_TEMPLATE_NAME = 'email_alert_tpl';
    process.env.WHATSAPP_TEMPLATE_LANG = 'en_US';

    let capturedUrl = null;
    let capturedOptions = null;

    global.fetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          messaging_product: 'whatsapp',
          messages: [{ id: 'wamid.HBgMOTE5ODc2NTQzMjEw' }]
        })
      };
    };

    const longSender = 'a'.repeat(120);
    const longSubject = 'b'.repeat(180);
    const longBody = 'c'.repeat(200);

    const result = await whatsappService.sendAlert('+91 98765-43210', {
      sender: longSender,
      subject: longSubject,
      body: longBody,
      receivedAt: '2026-12-24T09:30:00.000Z'
    });

    assert.equal(result.success, true);
    assert.equal(result.waMessageId, 'wamid.HBgMOTE5ODc2NTQzMjEw');
    assert.equal(result.error, null);

    assert.equal(capturedUrl, 'https://graph.facebook.com/v21.0/1234567890/messages');
    assert.equal(capturedOptions.method, 'POST');
    assert.ok(capturedOptions.signal instanceof AbortSignal);
    assert.equal(capturedOptions.headers.Authorization, 'Bearer test-token-value');
    assert.equal(capturedOptions.headers['Content-Type'], 'application/json');

    const sentPayload = JSON.parse(capturedOptions.body);
    assert.equal(sentPayload.messaging_product, 'whatsapp');
    assert.equal(sentPayload.to, '919876543210');
    assert.equal(sentPayload.type, 'template');
    assert.equal(sentPayload.template.name, 'email_alert_tpl');
    assert.equal(sentPayload.template.language.code, 'en_US');

    const params = sentPayload.template.components[0].parameters;
    assert.equal(params.length, 4);
    assert.equal(params[0].text.length, 100);
    assert.equal(params[1].text.length, 150);
    assert.equal(params[2].text.length, 150);
    assert.ok(params[3].text.length > 0 && params[3].text.length <= 40);
    // 2026-12-24T09:30:00.000Z in Asia/Kolkata (UTC+5:30) is 3:00 pm on 24 Dec 2026
    assert.match(params[3].text, /24 Dec 2026/);
    assert.match(params[3].text, /3:00\s*pm/i);
  });

  it('Live mode returns { success: false, waMessageId: null, error } on Meta API error response', async () => {
    process.env.MOCK_MODE = 'false';
    process.env.WHATSAPP_TOKEN = 'bad-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
    process.env.WHATSAPP_API_VERSION = 'v21.0';
    process.env.WHATSAPP_TEMPLATE_NAME = 'mail2whatsapp_alert';
    process.env.WHATSAPP_TEMPLATE_LANG = 'en';

    global.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({
        error: { message: 'Invalid OAuth access token.' }
      })
    });

    const result = await whatsappService.sendAlert('+919876543210', {
      sender: 'prof@university.edu',
      subject: 'Update',
      body: 'Details'
    });

    assert.equal(result.success, false);
    assert.equal(result.waMessageId, null);
    assert.equal(result.error, 'Invalid OAuth access token.');
  });

  it('Live mode returns failure when fetch throws network error or config is missing', async () => {
    process.env.MOCK_MODE = 'false';
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;

    const missingCfg = await whatsappService.sendAlert('+919876543210', {
      sender: 'prof@university.edu',
      subject: 'Update',
      body: 'Details'
    });
    assert.equal(missingCfg.success, false);
    assert.equal(missingCfg.waMessageId, null);
    assert.match(missingCfg.error, /Missing WHATSAPP_TOKEN/i);

    process.env.WHATSAPP_TOKEN = 'token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123';
    global.fetch = async () => {
      throw new Error('Network unreachable');
    };

    const netErr = await whatsappService.sendAlert('+919876543210', {
      sender: 'prof@university.edu',
      subject: 'Update',
      body: 'Details'
    });
    assert.equal(netErr.success, false);
    assert.equal(netErr.waMessageId, null);
    assert.equal(netErr.error, 'Network unreachable');
  });

  it('Twilio mode sends form-urlencoded POST with Basic auth and returns sid as waMessageId', async () => {
    process.env.MOCK_MODE = 'false';
    process.env.WHATSAPP_PROVIDER = 'twilio';
    process.env.TWILIO_ACCOUNT_SID = 'AC1234567890';
    process.env.TWILIO_AUTH_TOKEN = 'twilio_secret';
    process.env.TWILIO_WHATSAPP_FROM = '+14155238886';

    let capturedUrl = null;
    let capturedOptions = null;

    global.fetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        status: 201,
        json: async () => ({ sid: 'SM9988776655' })
      };
    };

    const result = await whatsappService.sendAlert('+91 98765-43210', {
      sender: 'prof@university.edu',
      subject: 'Exam Update',
      body: 'Room changed to 204',
      receivedAt: '2026-12-24T09:30:00.000Z'
    });

    assert.equal(result.success, true);
    assert.equal(result.waMessageId, 'SM9988776655');
    assert.equal(result.error, null);

    assert.equal(
      capturedUrl,
      'https://api.twilio.com/2010-04-01/Accounts/AC1234567890/Messages.json'
    );
    assert.equal(capturedOptions.method, 'POST');
    assert.ok(capturedOptions.signal instanceof AbortSignal);
    assert.equal(
      capturedOptions.headers.Authorization,
      'Basic ' + Buffer.from('AC1234567890:twilio_secret').toString('base64')
    );
    assert.equal(capturedOptions.headers['Content-Type'], 'application/x-www-form-urlencoded');

    const params = new URLSearchParams(capturedOptions.body);
    assert.equal(params.get('From'), 'whatsapp:+14155238886');
    assert.equal(params.get('To'), 'whatsapp:+919876543210');
    assert.match(params.get('Body'), /\*Mail2WhatsApp Alert\*/);
    assert.match(params.get('Body'), /From: prof@university\.edu/);
  });

  it('Twilio mode handles missing config and API errors cleanly', async () => {
    process.env.MOCK_MODE = 'false';
    process.env.WHATSAPP_PROVIDER = 'twilio';
    delete process.env.TWILIO_ACCOUNT_SID;

    const missing = await whatsappService.sendAlert('+919876543210', {
      sender: 'a@b.com',
      subject: 'Hi',
      body: 'Test'
    });
    assert.equal(missing.success, false);
    assert.equal(missing.waMessageId, null);
    assert.match(missing.error, /Missing Twilio configuration/);

    process.env.TWILIO_ACCOUNT_SID = 'AC123';
    process.env.TWILIO_AUTH_TOKEN = 'tok';
    process.env.TWILIO_WHATSAPP_FROM = 'whatsapp:+14155238886';

    global.fetch = async () => ({
      ok: false,
      status: 400,
      json: async () => ({ message: 'The To number is not a valid WhatsApp user.' })
    });

    const errRes = await whatsappService.sendAlert('+919876543210', {
      sender: 'a@b.com',
      subject: 'Hi',
      body: 'Test'
    });
    assert.equal(errRes.success, false);
    assert.equal(errRes.waMessageId, null);
    assert.equal(errRes.error, 'The To number is not a valid WhatsApp user.');
  });

  it('Twilio mode sends Body without ContentSid when unset, uses ContentSid when set, and adds helpful error for ContentSid Required', async () => {
    process.env.MOCK_MODE = 'false';
    process.env.WHATSAPP_PROVIDER = 'twilio';
    process.env.TWILIO_ACCOUNT_SID = 'AC123';
    process.env.TWILIO_AUTH_TOKEN = 'tok';
    process.env.TWILIO_WHATSAPP_FROM = 'whatsapp:+14155238886';
    delete process.env.TWILIO_CONTENT_SID;

    let capturedParams = null;
    global.fetch = async (url, options) => {
      capturedParams = new URLSearchParams(options.body);
      return { ok: true, status: 201, json: async () => ({ sid: 'SM_BODY' }) };
    };

    const bodyRes = await whatsappService.sendAlert('+919876543210', {
      sender: 'vip@example.com',
      subject: 'Hello',
      body: 'Plain text body'
    });
    assert.equal(bodyRes.success, true);
    assert.equal(capturedParams.has('ContentSid'), false);
    assert.ok(capturedParams.get('Body').includes('Plain text body'));

    // Friendly error when Twilio rejects with ContentSid Required / 63016
    global.fetch = async () => ({
      ok: false,
      status: 400,
      json: async () => ({ code: 63016, message: 'ContentSid Required' })
    });
    const csErr = await whatsappService.sendAlert('+919876543210', {
      sender: 'vip@example.com',
      subject: 'Hello',
      body: 'Test'
    });
    assert.equal(csErr.success, false);
    assert.match(csErr.error, /24-hour Sandbox window/i);

    // Uses ContentSid + ContentVariables when TWILIO_CONTENT_SID is configured
    process.env.TWILIO_CONTENT_SID = 'HX1234567890';
    global.fetch = async (url, options) => {
      capturedParams = new URLSearchParams(options.body);
      return { ok: true, status: 201, json: async () => ({ sid: 'SM_TPL' }) };
    };
    const tplRes = await whatsappService.sendAlert('+919876543210', {
      sender: 'vip@example.com',
      subject: 'Hello',
      body: 'Template body'
    });
    assert.equal(tplRes.success, true);
    assert.equal(capturedParams.get('ContentSid'), 'HX1234567890');
    assert.equal(capturedParams.has('Body'), false);
    const vars = JSON.parse(capturedParams.get('ContentVariables'));
    assert.equal(vars['1'], 'vip@example.com');
    assert.equal(vars['2'], 'Hello');
    delete process.env.TWILIO_CONTENT_SID;
  });
});

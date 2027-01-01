process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

const app = require('../app');
const db = require('../config/db');
const notificationRepository = require('../repositories/notificationRepository');
const userRepository = require('../repositories/userRepository');
const webhookController = require('../controllers/webhookController');

function signPayload(rawJson, secret) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(rawJson, 'utf8').digest('hex');
}

describe('Phase E: WhatsApp Webhook Verification & Signature Security (unit + mocked repo)', () => {
  let server;
  let baseUrl;
  let prevVerifyToken;
  let prevAppSecret;

  before(async () => {
    prevVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    prevAppSecret = process.env.WHATSAPP_APP_SECRET;
    process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_token_123';
    process.env.WHATSAPP_APP_SECRET = 'test_app_secret_456';

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (prevVerifyToken === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN;
    else process.env.WHATSAPP_VERIFY_TOKEN = prevVerifyToken;

    if (prevAppSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prevAppSecret;

    await new Promise((resolve) => server.close(resolve));
  });

  afterEach(() => {
    mock.restoreAll();
    process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_token_123';
    process.env.WHATSAPP_APP_SECRET = 'test_app_secret_456';
  });

  it('GET /api/webhooks/whatsapp returns hub.challenge when token matches and 403 on mismatch', async () => {
    const okRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test_verify_token_123&hub.challenge=998877`
    );
    const okText = await okRes.text();
    assert.equal(okRes.status, 200);
    assert.equal(okText, '998877');

    const badRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=998877`
    );
    assert.equal(badRes.status, 403);

    delete process.env.WHATSAPP_VERIFY_TOKEN;
    const missingRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test_verify_token_123&hub.challenge=998877`
    );
    assert.equal(missingRes.status, 500);
  });

  it('POST /api/webhooks/whatsapp rejects missing or invalid X-Hub-Signature-256', async () => {
    const payload = JSON.stringify({ entry: [] });

    const missingSig = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    });
    assert.equal(missingSig.status, 401);

    const badSig = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signPayload(payload, 'wrong_secret')
      },
      body: payload
    });
    assert.equal(badSig.status, 401);

    delete process.env.WHATSAPP_APP_SECRET;
    const noSecret = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': 'sha256=abc'
      },
      body: payload
    });
    assert.equal(noSecret.status, 500);
  });

  it('POST /api/webhooks/whatsapp verifies rawBody signature and updates delivered/read statuses', async () => {
    const statusCalls = [];
    mock.method(notificationRepository, 'updateStatusByWaMessageId', async (waMessageId, status) => {
      statusCalls.push({ waMessageId, status });
      return waMessageId === 'wamid.101' || waMessageId === 'wamid.102';
    });

    // Include irregular whitespace to prove rawBody (not re-serialized JSON) is verified
    const rawJson =
      '{\n  "object": "whatsapp_business_account",\n  "entry": [{\n    "changes": [{\n      "value": {\n        "statuses": [\n          { "id": "wamid.101", "status": "delivered" },\n          { "id": "wamid.102", "status": "read" },\n          { "id": "wamid.103", "status": "deleted" }\n        ]\n      }\n    }]\n  }]\n}';

    const signature = signPayload(rawJson, 'test_app_secret_456');

    const res = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signature
      },
      body: rawJson
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.received, true);
    assert.equal(body.data.updatedCount, 2);
    assert.deepEqual(statusCalls, [
      { waMessageId: 'wamid.101', status: 'delivered' },
      { waMessageId: 'wamid.102', status: 'read' }
    ]);
  });

  it('verifyWebhookSignature returns false when rawBody is missing or prefix is not sha256=', () => {
    assert.equal(webhookController.verifyWebhookSignature(null, 'sha256=abc', 'sec'), false);
    assert.equal(
      webhookController.verifyWebhookSignature(Buffer.from('{}'), 'md5=abc', 'sec'),
      false
    );
  });
});

describe('Phase E: WhatsApp Webhook Integration (MySQL Test DB)', () => {
  let server;
  let baseUrl;
  let prevAppSecret;

  before(async () => {
    prevAppSecret = process.env.WHATSAPP_APP_SECRET;
    process.env.WHATSAPP_APP_SECRET = 'mysql_webhook_secret';
    await db.setupTestDatabase();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (prevAppSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prevAppSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await db.closePool();
  });

  beforeEach(async () => {
    await db.execute('DELETE FROM users');
  });

  it('updates MySQL notifications.status from sent to delivered via signed webhook', async () => {
    const user = await userRepository.create({
      name: 'Webhook User',
      email: 'webhook@example.com',
      passwordHash: 'hash',
      whatsappNumber: '+919876543210'
    });

    const pending = await notificationRepository.createPendingIfNew({
      userId: user.id,
      emailId: 'gm_wh_1',
      sender: 'prof@university.edu',
      subject: 'Exam notice',
      matchReason: 'Preferred sender'
    });

    await notificationRepository.updateStatusById(pending.id, user.id, {
      status: 'sent',
      waMessageId: 'wamid.dbtest1',
      sentAt: new Date()
    });

    const rawJson = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [{ id: 'wamid.dbtest1', status: 'delivered' }]
              }
            }
          ]
        }
      ]
    });

    const res = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signPayload(rawJson, 'mysql_webhook_secret')
      },
      body: rawJson
    });

    assert.equal(res.status, 200);
    const list = await notificationRepository.findByUserId(user.id);
    assert.equal(list.items[0].status, 'delivered');
  });
});

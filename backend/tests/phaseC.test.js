process.env.NODE_ENV = 'test';

const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const gmailController = require('../controllers/gmailController');
const gmailService = require('../services/gmailService');

describe('Phase C: Security Hardening', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('throws when JWT_SECRET is missing (no hardcoded fallback)', () => {
    const prev = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      assert.throws(() => getJwtSecret(), /JWT_SECRET environment variable is required/);

      process.env.JWT_SECRET = '   ';
      assert.throws(() => getJwtSecret(), /JWT_SECRET environment variable is required/);
    } finally {
      if (prev === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prev;
    }
  });

  it('rejects valid JWT if user no longer exists in database', async () => {
    mock.method(userRepository, 'findById', async () => null);

    const token = jwt.sign({ userId: 999, email: 'deleted@example.com' }, getJwtSecret(), {
      expiresIn: '1h'
    });

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const body = await res.json();

    assert.equal(res.status, 401);
    assert.equal(body.success, false);
    assert.match(body.error.message, /no longer exists/i);
  });

  it('allows CORS only for http://localhost:5173 and blocks other origins', async () => {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' }
    });
    assert.equal(
      allowedRes.headers.get('access-control-allow-origin'),
      'http://localhost:5173'
    );
    assert.equal(allowedRes.headers.get('access-control-allow-credentials'), 'true');

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://evil.example' }
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);

    const oldPortRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:3000' }
    });
    assert.equal(oldPortRes.headers.get('access-control-allow-origin'), null);
  });

  it('requires GMAIL_STATE_SECRET and signed stateToken for OAuth', async () => {
    const prev = process.env.GMAIL_STATE_SECRET;
    try {
      delete process.env.GMAIL_STATE_SECRET;
      assert.throws(() => gmailController.createSignedState(1), /GMAIL_STATE_SECRET/);
    } finally {
      if (prev === undefined) delete process.env.GMAIL_STATE_SECRET;
      else process.env.GMAIL_STATE_SECRET = prev;
    }

    await assert.rejects(() => gmailService.getAuthUrl(1), /Signed OAuth stateToken is required/);

    const signed = gmailController.createSignedState(15);
    const verified = gmailController.verifySignedState(signed);
    assert.equal(verified.userId, 15);

    assert.equal(gmailController.verifySignedState('15'), null);
    assert.equal(gmailController.verifySignedState(`${signed}tamper`), null);
  });
});

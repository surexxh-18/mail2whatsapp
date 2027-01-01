process.env.NODE_ENV = 'test';

const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const gmailController = require('../controllers/gmailController');

describe('Phase 2 Fixes: Gmail Callback Browser Redirect & mockGmail Flag', () => {
  let server;
  let baseUrl;
  let prevMockGmail;

  before(async () => {
    prevMockGmail = process.env.MOCK_GMAIL;
    process.env.MOCK_GMAIL = 'true';

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (prevMockGmail === undefined) delete process.env.MOCK_GMAIL;
    else process.env.MOCK_GMAIL = prevMockGmail;
    await new Promise((resolve) => server.close(resolve));
  });

  afterEach(() => {
    mock.restoreAll();
    process.env.MOCK_GMAIL = 'true';
  });

  it('GET /api/gmail/connect-url returns mockGmail flag matching MOCK_GMAIL', async () => {
    mock.method(userRepository, 'findById', async () => ({
      id: 7,
      name: 'Tester',
      email: 't@example.com',
      whatsappNumber: '+919876543210'
    }));

    const token = jwt.sign({ userId: 7, email: 't@example.com' }, getJwtSecret(), {
      expiresIn: '1h'
    });

    const mockRes = await fetch(`${baseUrl}/api/gmail/connect-url`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const mockBody = await mockRes.json();
    assert.equal(mockRes.status, 200);
    assert.equal(mockBody.data.mockGmail, true);

    process.env.MOCK_GMAIL = 'false';
    const realRes = await fetch(`${baseUrl}/api/gmail/connect-url`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const realBody = await realRes.json();
    assert.equal(realRes.status, 200);
    assert.equal(realBody.data.mockGmail, false);
  });

  it('GET /api/gmail/callback redirects to frontend when Accept includes text/html', async () => {
    mock.method(userRepository, 'findById', async () => ({
      id: 7,
      name: 'Tester',
      email: 't@example.com',
      whatsappNumber: '+919876543210'
    }));
    mock.method(gmailTokenRepository, 'upsertToken', async () => ({ userId: 7, saved: true }));

    const state = gmailController.createSignedState(7);

    const okRedirect = await fetch(
      `${baseUrl}/api/gmail/callback?code=abc123&state=${encodeURIComponent(state)}`,
      {
        headers: { Accept: 'text/html,application/xhtml+xml' },
        redirect: 'manual'
      }
    );
    assert.equal(okRedirect.status, 302);
    const okLocation = okRedirect.headers.get('location');
    assert.equal(okLocation, 'http://localhost:5173/?gmail=connected');

    const errRedirect = await fetch(
      `${baseUrl}/api/gmail/callback?code=abc123&state=bad.state`,
      {
        headers: { Accept: 'text/html,application/xhtml+xml' },
        redirect: 'manual'
      }
    );
    assert.equal(errRedirect.status, 302);
    const errLocation = errRedirect.headers.get('location');
    assert.equal(errLocation, 'http://localhost:5173/?gmail=error');
  });
});

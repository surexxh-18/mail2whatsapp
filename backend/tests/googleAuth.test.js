const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const app = require('../app');
const googleAuthService = require('../services/googleAuthService');
const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('POST /api/auth/google', () => {
  const origVerify = googleAuthService.verifyGoogleIdToken;
  const origFindByEmail = userRepository.findByEmail;
  const origCreate = userRepository.create;
  const origUpsertPref = preferenceRepository.upsertByUserId;

  afterEach(() => {
    googleAuthService.verifyGoogleIdToken = origVerify;
    userRepository.findByEmail = origFindByEmail;
    userRepository.create = origCreate;
    preferenceRepository.upsertByUserId = origUpsertPref;
  });

  it('rejects missing credential with 400', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.equal(res.status, 400);
    } finally {
      server.close();
    }
  });

  it('creates new user and returns JWT on first Google sign-in', async () => {
    googleAuthService.verifyGoogleIdToken = async () => ({
      googleId: 'g-sub-new-001',
      email: 'newgoogle@example.com',
      name: 'New Google User',
      picture: 'https://example.com/avatar.png'
    });
    userRepository.findByEmail = async () => null;
    userRepository.create = async (payload) => ({
      id: 77,
      name: payload.name,
      email: payload.email,
      whatsappNumber: payload.whatsappNumber,
      createdAt: '2026-12-28T10:00:00.000Z'
    });
    let prefInitialized = false;
    preferenceRepository.upsertByUserId = async (uid) => {
      prefInitialized = uid === 77;
      return {};
    };

    const { server, baseUrl } = await startTestServer();
    try {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: 'mock-id-token-new' })
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.data.user.id, 77);
      assert.equal(body.data.user.email, 'newgoogle@example.com');
      assert.equal(body.data.user.googleId, 'g-sub-new-001');
      assert.equal(body.data.user.authProvider, 'google');
      assert.ok(body.data.token);
      assert.equal(prefInitialized, true);
    } finally {
      server.close();
    }
  });

  it('logs in existing user and links googleId without duplicating account', async () => {
    googleAuthService.verifyGoogleIdToken = async () => ({
      googleId: 'g-sub-existing-002',
      email: 'existing@example.com',
      name: 'Existing User',
      picture: null
    });
    userRepository.findByEmail = async () => ({
      id: 12,
      name: 'Existing User',
      email: 'existing@example.com',
      password_hash: 'hashed',
      whatsapp_number: '+919876543210',
      created_at: '2026-12-20T00:00:00.000Z'
    });
    let createCalled = false;
    userRepository.create = async () => {
      createCalled = true;
      return null;
    };

    const { server, baseUrl } = await startTestServer();
    try {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: 'mock-id-token-existing' })
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(createCalled, false);
      assert.equal(body.data.user.id, 12);
      assert.equal(body.data.user.googleId, 'g-sub-existing-002');
      assert.equal(body.data.user.authProvider, 'google');
      assert.ok(body.data.token);
    } finally {
      server.close();
    }
  });
});
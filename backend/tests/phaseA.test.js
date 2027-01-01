process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const db = require('../config/db');
const app = require('../app');
const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');

describe('Phase A: Unit Tests (Token Encryption & Helpers)', () => {
  it('encryptToken and decryptToken round-trip safely and reject tampered ciphertext', () => {
    const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
    process.env.TOKEN_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    try {
      const secret = '1//0gFakeRefreshTokenValue';
      const encrypted = gmailTokenRepository.encryptToken(secret);

      assert.notEqual(encrypted, secret);
      assert.equal(encrypted.split(':').length, 3);
      assert.equal(gmailTokenRepository.decryptToken(encrypted), secret);

      const parts = encrypted.split(':');
      const tampered = `${parts[0]}:${parts[1]}:ff${parts[2].slice(2)}`;
      assert.throws(() => gmailTokenRepository.decryptToken(tampered));
    } finally {
      process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    }
  });

  it('userRepository.sanitizeUser strips password_hash and maps fields cleanly', () => {
    const sanitized = userRepository.sanitizeUser({
      id: 7,
      name: 'Ravi',
      email: 'ravi@example.com',
      password_hash: '$2b$10$secret',
      whatsapp_number: '+919876543210',
      created_at: '2026-12-24T00:00:00.000Z'
    });

    assert.deepEqual(sanitized, {
      id: 7,
      name: 'Ravi',
      email: 'ravi@example.com',
      whatsappNumber: '+919876543210',
      createdAt: '2026-12-24T00:00:00.000Z'
    });
    assert.equal(sanitized.password_hash, undefined);
  });

  it('preferenceRepository.parseJsonArray handles JSON strings, arrays, and invalid inputs', () => {
    assert.deepEqual(preferenceRepository.parseJsonArray('["a@b.com", " c@d.com "]'), ['a@b.com', 'c@d.com']);
    assert.deepEqual(preferenceRepository.parseJsonArray(['urgent', '']), ['urgent']);
    assert.deepEqual(preferenceRepository.parseJsonArray('not-json'), []);
  });
});

describe('Phase A: Auth Controller HTTP Flow (mocked repositories)', () => {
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

  it('register, login, and me validate inputs, hash password, and return JWT', async () => {
    const users = [];
    mock.method(userRepository, 'findByEmail', async (email) =>
      users.find((u) => u.email === String(email).trim().toLowerCase()) || null
    );
    mock.method(userRepository, 'create', async ({ name, email, passwordHash, whatsappNumber }) => {
      const user = {
        id: users.length + 1,
        name,
        email: email.toLowerCase(),
        password_hash: passwordHash,
        whatsapp_number: whatsappNumber,
        created_at: new Date().toISOString()
      };
      users.push(user);
      return userRepository.sanitizeUser(user);
    });
    mock.method(userRepository, 'findById', async (id) => {
      const u = users.find((item) => item.id === id);
      return userRepository.sanitizeUser(u || null);
    });
    mock.method(preferenceRepository, 'upsertByUserId', async (userId) => ({
      userId,
      preferredSenders: [],
      priorityKeywords: [],
      spamKeywords: []
    }));

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Meena',
        email: 'meena@example.com',
        password: 'Password123!',
        whatsappNumber: '+919876543210'
      })
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);
    assert.equal(regBody.success, true);
    assert.equal(regBody.data.user.email, 'meena@example.com');
    assert.ok(regBody.data.token);

    // Password stored hashed, not plain
    assert.notEqual(users[0].password_hash, 'Password123!');

    // Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Meena',
        email: 'meena@example.com',
        password: 'Password123!'
      })
    });
    assert.equal(dupRes.status, 409);

    // Login -> 200
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meena@example.com', password: 'Password123!' })
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.ok(loginBody.data.token);

    // Me -> 200
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.data.token}` }
    });
    const meBody = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(meBody.data.user.name, 'Meena');
  });
});

describe('Phase A: Auth & Repositories Integration (MySQL Test DB)', () => {
  let server;
  let baseUrl;

  before(async () => {
    await db.setupTestDatabase();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await db.closePool();
  });

  beforeEach(async () => {
    await db.execute('DELETE FROM users');
  });

  it('POST /api/auth/register, POST /api/auth/login, and GET /api/auth/me work with MySQL', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Kiran Kumar',
        email: 'kiran@example.com',
        password: 'Password123!',
        whatsappNumber: '+919876543210'
      })
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);
    assert.equal(regBody.success, true);
    assert.equal(regBody.data.user.email, 'kiran@example.com');
    assert.equal(regBody.data.user.password_hash, undefined);
    assert.ok(regBody.data.token);

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Kiran Two',
        email: 'kiran@example.com',
        password: 'Password123!'
      })
    });
    assert.equal(dupRes.status, 409);

    // Wrong password rejected with 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'kiran@example.com', password: 'WrongPassword' })
    });
    assert.equal(badLogin.status, 401);

    // Valid login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'kiran@example.com', password: 'Password123!' })
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.ok(loginBody.data.token);

    // GET /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.data.token}` }
    });
    const meBody = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(meBody.data.user.id, regBody.data.user.id);
    assert.equal(meBody.data.user.whatsappNumber, '+919876543210');
  });

  it('Repositories store encrypted Gmail token and deduplicate pending notifications', async () => {
    const user = await userRepository.create({
      name: 'Repo Tester',
      email: 'repo@example.com',
      passwordHash: 'hash',
      whatsappNumber: '+15551234567'
    });

    // Encrypted Gmail token round-trip in MySQL
    await gmailTokenRepository.upsertToken(user.id, 'refresh_secret_abc');
    const rawRows = await db.query('SELECT refresh_token FROM gmail_tokens WHERE user_id = ?', [user.id]);
    assert.notEqual(rawRows[0].refresh_token, 'refresh_secret_abc');
    const stored = await gmailTokenRepository.findByUserId(user.id);
    assert.equal(stored.refreshToken, 'refresh_secret_abc');

    // Deduplicate pending notification
    const first = await notificationRepository.createPendingIfNew({
      userId: user.id,
      emailId: 'email_001',
      sender: 'prof@university.edu',
      subject: 'Exam tomorrow',
      matchReason: 'Preferred sender'
    });
    assert.equal(first.created, true);

    const second = await notificationRepository.createPendingIfNew({
      userId: user.id,
      emailId: 'email_001',
      sender: 'prof@university.edu',
      subject: 'Exam tomorrow'
    });
    assert.equal(second.created, false);
  });
});

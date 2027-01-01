process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-phase1-export-12345';

const { describe, it, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../app');
const db = require('../config/db');
const { getJwtSecret } = require('../middleware/auth');
const userRepository = require('../repositories/userRepository');
const notificationRepository = require('../repositories/notificationRepository');
const {
  escapeCsvCell,
  buildNotificationsCsv
} = require('../controllers/notificationController');

function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function makeToken(userId, email = 'export@example.com') {
  return jwt.sign({ userId, email }, getJwtSecret(), { expiresIn: '1h' });
}

describe('Phase 1 (Export): CSV Formula Protection & UTF-8 BOM', () => {
  it('neutralizes CSV formula injection characters (=, +, -, @, tab, CR, leading space)', () => {
    assert.equal(escapeCsvCell('=1+1'), "'=1+1");
    assert.equal(escapeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
    assert.equal(escapeCsvCell('-cmd|calc'), "'-cmd|calc");
    assert.equal(escapeCsvCell('@evil()'), "'@evil()");
    assert.equal(escapeCsvCell(' =HYPERLINK("http://x")'), '"\' =HYPERLINK(""http://x"")"');
    assert.equal(escapeCsvCell('Normal Subject'), 'Normal Subject');
    assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  });

  it('prepends UTF-8 BOM and formats all columns properly', () => {
    const csv = buildNotificationsCsv([
      {
        id: 10,
        emailId: 'msg_1',
        sender: 'boss@example.com',
        subject: '=SUM(1,2) Alert',
        matchReason: 'Priority keyword: urgent',
        status: 'sent',
        waMessageId: 'wamid_123',
        sentAt: '2026-12-27T10:00:00.000Z'
      }
    ]);

    assert.ok(csv.startsWith('\uFEFFID,Email ID,Sender,Subject,Match Reason,Status,WhatsApp Message ID,Sent At\r\n'));
    assert.ok(csv.includes('"\'=SUM(1,2) Alert"'));
    assert.ok(csv.includes('wamid_123'));
  });
});

describe('Phase 1 (Export): HTTP Route Validation & Auth (mocked repo)', () => {
  let server;
  let baseUrl;
  let originalFindById;
  let originalFindAllForExport;

  beforeEach(async () => {
    originalFindById = userRepository.findById;
    originalFindAllForExport = notificationRepository.findAllForExport;
    userRepository.findById = async (id) => ({
      id,
      name: 'Tester',
      email: 'export@example.com',
      whatsappNumber: '+919876543210'
    });
    ({ server, baseUrl } = await startServer());
  });

  afterEach(async () => {
    userRepository.findById = originalFindById;
    notificationRepository.findAllForExport = originalFindAllForExport;
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/notifications/export`);
    assert.equal(res.status, 401);
  });

  it('rejects invalid status, invalid dates, and from > to with 400', async () => {
    const token = makeToken(7);
    const badStatus = await fetch(`${baseUrl}/api/notifications/export?status=bogus`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(badStatus.status, 400);

    const badDate = await fetch(`${baseUrl}/api/notifications/export?from=not-a-date`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(badDate.status, 400);

    const reversedRange = await fetch(
      `${baseUrl}/api/notifications/export?from=2026-12-28&to=2026-12-20`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(reversedRange.status, 400);
  });

  it('exports all matching rows for the authenticated user with UTF-8 CSV headers', async () => {
    let capturedArgs = null;
    notificationRepository.findAllForExport = async (userId, filters) => {
      capturedArgs = { userId, filters };
      return [
        {
          id: 1,
          emailId: 'm1',
          sender: 'a@example.com',
          subject: '+100 Bonus',
          matchReason: 'Preferred sender',
          status: 'sent',
          waMessageId: 'wa_1',
          sentAt: '2026-12-27T08:00:00.000Z'
        }
      ];
    };

    const token = makeToken(42);
    const res = await fetch(
      `${baseUrl}/api/notifications/export?status=sent&from=2026-12-26&to=2026-12-27`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/csv;\s*charset=utf-8/i);
    assert.match(
      res.headers.get('content-disposition') || '',
      /attachment;\s*filename="mail2whatsapp-notifications\.csv"/i
    );
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const body = buf.subarray(3).toString('utf8');
    assert.ok(body.includes("'+100 Bonus"));
    assert.equal(capturedArgs.userId, 42);
    assert.equal(capturedArgs.filters.status, 'sent');
    assert.ok(capturedArgs.filters.fromDate instanceof Date);
    assert.ok(capturedArgs.filters.toDate instanceof Date);
  });
});

describe('Phase 1 (Export): Live MySQL 8 Integration (Test DB)', () => {
  let server;
  let baseUrl;
  let userA;
  let userB;

  beforeEach(async () => {
    await db.setupTestDatabase();
    userA = await userRepository.create({
      name: 'Export A',
      email: `export_a_${Date.now()}@example.com`,
      passwordHash: 'hash_a',
      whatsappNumber: '+919800000001'
    });
    userB = await userRepository.create({
      name: 'Export B',
      email: `export_b_${Date.now()}@example.com`,
      passwordHash: 'hash_b',
      whatsappNumber: '+919800000002'
    });

    const pA1 = await notificationRepository.createPendingIfNew({
      userId: userA.id,
      emailId: 'exp_a1',
      sender: 'vip@example.com',
      subject: '=FORMULA_ATTACK'
    });
    await notificationRepository.updateStatusById(pA1.id, userA.id, {
      status: 'sent',
      matchReason: 'Preferred sender',
      waMessageId: 'wa_exp_a1',
      sentAt: new Date('2026-12-27T09:00:00.000Z')
    });

    const pA2 = await notificationRepository.createPendingIfNew({
      userId: userA.id,
      emailId: 'exp_a2',
      sender: 'spam@example.com',
      subject: 'Buy now'
    });
    await notificationRepository.updateStatusById(pA2.id, userA.id, {
      status: 'skipped',
      matchReason: 'Spam keyword'
    });

    const pB1 = await notificationRepository.createPendingIfNew({
      userId: userB.id,
      emailId: 'exp_b1',
      sender: 'secret@other.com',
      subject: 'OTHER_USER_SECRET'
    });
    await notificationRepository.updateStatusById(pB1.id, userB.id, {
      status: 'sent',
      matchReason: 'Preferred sender',
      waMessageId: 'wa_exp_b1',
      sentAt: new Date('2026-12-27T09:05:00.000Z')
    });

    ({ server, baseUrl } = await startServer());
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (userA) await db.execute('DELETE FROM users WHERE id = ?', [userA.id]);
    if (userB) await db.execute('DELETE FROM users WHERE id = ?', [userB.id]);
  });

  after(async () => {
    await db.closePool();
  });

  it('isolates export strictly to the logged-in user and filters by status and date', async () => {
    const tokenA = makeToken(userA.id, userA.email);
    const res = await fetch(
      `${baseUrl}/api/notifications/export?status=sent&from=2026-12-27&to=2026-12-27`,
      { headers: { Authorization: `Bearer ${tokenA}` } }
    );

    assert.equal(res.status, 200);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const csv = buf.subarray(3).toString('utf8');
    assert.ok(csv.includes("'=FORMULA_ATTACK"));
    assert.ok(!csv.includes('OTHER_USER_SECRET'));
    assert.ok(!csv.includes('Buy now'));
  });
});

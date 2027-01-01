process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../config/db');

describe('Phase 2: DB Config Isolation (unit)', () => {
  it('uses separate test database and never the real database when NODE_ENV=test', () => {
    const activeDb = db.getDatabaseName();
    assert.equal(activeDb, process.env.TEST_DB_NAME || 'mail2whatsapp_test');
    assert.notEqual(activeDb, process.env.DB_NAME || 'mail2whatsapp');
  });

  it('throws if TEST_DB_NAME equals DB_NAME in test mode', () => {
    const prevTestDb = process.env.TEST_DB_NAME;
    const prevDb = process.env.DB_NAME;
    try {
      process.env.DB_NAME = 'same_db';
      process.env.TEST_DB_NAME = 'same_db';
      assert.throws(() => db.getDatabaseName(), /must be different/i);
    } finally {
      process.env.TEST_DB_NAME = prevTestDb;
      process.env.DB_NAME = prevDb;
    }
  });

  it('refuses setupTestDatabase() outside NODE_ENV=test', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      await assert.rejects(() => db.setupTestDatabase(), /NODE_ENV === "test"/);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});

describe('Phase 2: MySQL 8 Live Schema & Connection Pool', () => {
  before(async () => {
    await db.setupTestDatabase();
  });

  after(async () => {
    await db.closePool();
  });

  it('pings MySQL 8 test database successfully', async () => {
    const ok = await db.ping();
    assert.equal(ok, true);
  });

  it('creates all 4 required tables with CASCADE foreign keys and expected indexes', async () => {
    const dbName = db.getDatabaseName();

    const tables = await db.query(
      `SELECT TABLE_NAME
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ?`,
      [dbName]
    );
    const tableNames = tables.map((t) => t.TABLE_NAME).sort();
    assert.deepEqual(tableNames, [
      'gmail_tokens',
      'notifications',
      'preferences',
      'routing_roles',
      'routing_rules',
      'user_settings',
      'users'
    ]);

    // Verify ON DELETE CASCADE on all foreign keys
    const fks = await db.query(
      `SELECT CONSTRAINT_NAME, TABLE_NAME, DELETE_RULE
       FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = ?`,
      [dbName]
    );
    assert.equal(fks.length, 7);
    for (const fk of fks) {
      assert.equal(fk.DELETE_RULE, 'CASCADE', `${fk.CONSTRAINT_NAME} should cascade on delete`);
    }

    // Verify notifications status ENUM and unique/index keys
    const statusCol = await db.query(
      `SELECT COLUMN_TYPE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'status'`,
      [dbName]
    );
    assert.equal(
      statusCol[0].COLUMN_TYPE,
      "enum('pending','sent','delivered','read','failed','skipped','held')"
    );

    const indexes = await db.query(
      `SELECT DISTINCT INDEX_NAME
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'notifications'`,
      [dbName]
    );
    const indexNames = indexes.map((i) => i.INDEX_NAME);
    assert.ok(indexNames.includes('uq_notifications_user_email'));
    assert.ok(indexNames.includes('idx_wa_message_id'));
  });
});

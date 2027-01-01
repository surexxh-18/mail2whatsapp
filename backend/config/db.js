const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

function getDatabaseName() {
  if (process.env.NODE_ENV === 'test') {
    const testDb = process.env.TEST_DB_NAME || 'mail2whatsapp_test';
    const realDb = process.env.DB_NAME || 'mail2whatsapp';
    if (testDb === realDb) {
      throw new Error('TEST_DB_NAME must be different from DB_NAME to protect real data.');
    }
    return testDb;
  }
  return process.env.DB_NAME || 'mail2whatsapp';
}

function getBaseConnectionConfig() {
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    allowPublicKeyRetrieval: true
  };
}

let pool = null;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...getBaseConnectionConfig(),
      database: getDatabaseName(),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });
  }
  return pool;
}

async function query(sql, params = []) {
  const [rows] = await getPool().query(sql, params);
  return rows;
}

async function execute(sql, params = []) {
  const [result] = await getPool().execute(sql, params);
  return result;
}

async function ping() {
  await getPool().query('SELECT 1');
  return true;
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Test-only helper: ensures TEST_DB_NAME exists and applies database/schema.sql.
 * Refuses to run unless NODE_ENV === 'test'.
 */
async function setupTestDatabase() {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setupTestDatabase() can only be called when NODE_ENV === "test".');
  }

  const testDbName = getDatabaseName();
  const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const statements = schemaSql
    .replace(/^\s*--.*$/gm, '')
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const connection = await mysql.createConnection(getBaseConnectionConfig());
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${testDbName.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await connection.changeUser({ database: testDbName });
    for (const stmt of statements) {
      await connection.query(stmt);
    }

    const migrationsDir = path.resolve(__dirname, '../../database/migrations');
    if (fs.existsSync(migrationsDir)) {
      const migrationFiles = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      for (const file of migrationFiles) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        const migStatements = sql
          .replace(/^\s*--.*$/gm, '')
          .split(/;\s*(?:\r?\n|$)/)
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        for (const stmt of migStatements) {
          try {
            await connection.query(stmt);
          } catch (err) {
            // Allow idempotent re-runs of ADD COLUMN migrations on existing test DB
            if (err && (err.errno === 1060 || err.code === 'ER_DUP_FIELDNAME')) {
              continue;
            }
            throw err;
          }
        }
      }
    }
  } finally {
    await connection.end();
  }
}

module.exports = {
  getDatabaseName,
  getPool,
  query,
  execute,
  ping,
  closePool,
  setupTestDatabase
};

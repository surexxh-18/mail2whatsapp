const db = require('../config/db');

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    whatsappNumber: row.whatsapp_number || '',
    createdAt: row.created_at
  };
}

async function findByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const rows = await db.query(
    'SELECT id, name, email, password_hash, whatsapp_number, created_at FROM users WHERE email = ? LIMIT 1',
    [normalized]
  );
  return rows[0] || null;
}

async function findRawById(id) {
  const rows = await db.query(
    'SELECT id, name, email, password_hash, whatsapp_number, created_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

async function findById(id) {
  const rows = await db.query(
    'SELECT id, name, email, whatsapp_number, created_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
  return sanitizeUser(rows[0] || null);
}

async function create({ name, email, passwordHash, whatsappNumber = '' }) {
  const cleanName = String(name).trim();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanPhone = String(whatsappNumber || '').trim();

  const result = await db.execute(
    'INSERT INTO users (name, email, password_hash, whatsapp_number) VALUES (?, ?, ?, ?)',
    [cleanName, cleanEmail, passwordHash, cleanPhone]
  );

  return findById(result.insertId);
}

async function updateProfile(id, { name, whatsappNumber }) {
  const fields = [];
  const params = [];

  if (name !== undefined) {
    fields.push('name = ?');
    params.push(String(name).trim());
  }
  if (whatsappNumber !== undefined) {
    fields.push('whatsapp_number = ?');
    params.push(String(whatsappNumber).trim());
  }

  if (fields.length === 0) {
    return findById(id);
  }

  params.push(id);
  await db.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
  return findById(id);
}

async function deleteById(id) {
  const result = await db.execute('DELETE FROM users WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

module.exports = {
  sanitizeUser,
  findByEmail,
  findRawById,
  findById,
  create,
  updateProfile,
  deleteById
};

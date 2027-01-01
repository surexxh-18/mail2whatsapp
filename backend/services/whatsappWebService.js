const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const whatsappService = require('./whatsappService');

const BASE_SESSIONS_DIR = path.resolve(__dirname, '../data/wa-sessions');
const PHONE_DIGITS_REGEX = /^[1-9]\d{7,14}$/;

/** @type {Map<string, any>} */
const sessions = new Map();
let baileysLoader = null;

function sanitizeUserId(userId) {
  return String(userId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function getUserSessionDir(userId, baseDir = BASE_SESSIONS_DIR) {
  return path.join(baseDir, sanitizeUserId(userId));
}

function extractPhoneFromJid(jid) {
  if (!jid) return null;
  const digits = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits ? `+${digits}` : null;
}

function toSelfJid(jidOrPhone) {
  const digits = String(jidOrPhone || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits ? `${digits}@s.whatsapp.net` : null;
}

async function loadBaileys(deps = {}) {
  if (deps.baileys) return deps.baileys;
  if (!baileysLoader) {
    baileysLoader = import('@whiskeysockets/baileys');
  }
  return baileysLoader;
}

function ensureSessionRecord(userId) {
  const key = sanitizeUserId(userId);
  if (!sessions.has(key)) {
    sessions.set(key, {
      userId: key,
      sock: null,
      status: 'disconnected',
      qrDataUrl: null,
      pairingCode: null,
      phone: null,
      error: null,
      manualStop: false
    });
  }
  return sessions.get(key);
}

function getStatus(userId) {
  const key = sanitizeUserId(userId);
  const rec = sessions.get(key);
  if (!rec) {
    return {
      status: 'disconnected',
      qrDataUrl: null,
      pairingCode: null,
      phone: null
    };
  }
  return {
    status: rec.status,
    qrDataUrl: rec.qrDataUrl || null,
    pairingCode: rec.pairingCode || null,
    phone: rec.phone || null
  };
}

function isConnected(userId) {
  const rec = sessions.get(sanitizeUserId(userId));
  return Boolean(rec && rec.status === 'connected' && rec.sock);
}

function closeSocketQuietly(rec) {
  if (rec && rec.sock) {
    try {
      rec.sock.ev.removeAllListeners();
      rec.sock.end(undefined);
    } catch {
      // ignore socket cleanup errors
    }
    rec.sock = null;
  }
}

async function initSocket(userId, options = {}, deps = {}) {
  const key = sanitizeUserId(userId);
  const rec = ensureSessionRecord(key);
  const dir = getUserSessionDir(key, deps.baseDir || BASE_SESSIONS_DIR);
  fs.mkdirSync(dir, { recursive: true });

  closeSocketQuietly(rec);
  rec.manualStop = false;
  rec.error = null;

  const baileys = await loadBaileys(deps);
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;

  const { state, saveCreds } = await useMultiFileAuthState(dir);
  let version;
  try {
    if (typeof fetchLatestBaileysVersion === 'function') {
      const latest = await fetchLatestBaileysVersion();
      version = latest?.version;
    }
  } catch {
    version = undefined;
  }

  const noopLogger = {
    level: 'silent',
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    fatal: () => {},
    child: () => noopLogger
  };

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    printQRInTerminal: false,
    browser: Browsers && Browsers.ubuntu ? Browsers.ubuntu('Mail2WhatsApp') : ['Mail2WhatsApp', 'Chrome', '1.0.0'],
    logger: noopLogger,
    syncFullHistory: false
  });

  rec.sock = sock;
  sock.ev.on('creds.update', saveCreds);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve(getStatus(key));
      }
    };

    const timer = setTimeout(finish, options.waitMs || 7000);
    if (typeof timer.unref === 'function') timer.unref();

    if (options.pairingPhoneDigits && !sock.authState?.creds?.registered) {
      rec.status = 'pairing';
      rec.qrDataUrl = null;
      rec.phone = `+${options.pairingPhoneDigits}`;
      setTimeout(async () => {
        try {
          if (rec.sock !== sock) return;
          const code = await sock.requestPairingCode(options.pairingPhoneDigits);
          rec.pairingCode = String(code || '').trim();
          rec.status = 'pairing';
        } catch (err) {
          rec.error = err && err.message ? err.message : 'Failed to request pairing code.';
          rec.status = 'disconnected';
        } finally {
          clearTimeout(timer);
          finish();
        }
      }, 1200);
    }

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update || {};

      if (qr && !options.pairingPhoneDigits) {
        try {
          rec.qrDataUrl = await QRCode.toDataURL(qr, { width: 260, margin: 2 });
          rec.pairingCode = null;
          rec.status = 'qr';
          clearTimeout(timer);
          finish();
        } catch {
          // ignore QR render error
        }
      }

      if (connection === 'open') {
        rec.status = 'connected';
        rec.qrDataUrl = null;
        rec.pairingCode = null;
        rec.phone = extractPhoneFromJid(sock.user?.id) || rec.phone;
        clearTimeout(timer);
        finish();
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut =
          DisconnectReason && statusCode === DisconnectReason.loggedOut;

        if (rec.manualStop || loggedOut) {
          rec.status = 'disconnected';
          rec.qrDataUrl = null;
          rec.pairingCode = null;
          rec.phone = null;
          closeSocketQuietly(rec);
          if (loggedOut) {
            fs.rmSync(dir, { recursive: true, force: true });
          }
          clearTimeout(timer);
          finish();
        } else if (!options.pairingPhoneDigits) {
          // Reconnect automatically on transient stream restart
          initSocket(key, { waitMs: 3000 }, deps).catch(() => {});
        }
      }
    });
  });
}

async function startQrSession(userId, deps = {}) {
  const existing = getStatus(userId);
  if (existing.status === 'connected') {
    return existing;
  }
  return initSocket(userId, { waitMs: 7000 }, deps);
}

async function requestPairingCode(userId, phone, deps = {}) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!PHONE_DIGITS_REGEX.test(digits)) {
    const err = new Error('Valid E.164 phone number is required (e.g. +91XXXXXXXXXX).');
    err.statusCode = 400;
    throw err;
  }

  // Clear stale creds if not yet connected so pairing code generates cleanly
  const dir = getUserSessionDir(userId, deps.baseDir || BASE_SESSIONS_DIR);
  if (!isConnected(userId) && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const status = await initSocket(
    userId,
    { pairingPhoneDigits: digits, waitMs: 8000 },
    deps
  );

  const rec = ensureSessionRecord(userId);
  if (rec.error && !status.pairingCode) {
    const err = new Error(rec.error);
    err.statusCode = 502;
    throw err;
  }
  return status;
}

async function disconnect(userId, deps = {}) {
  const key = sanitizeUserId(userId);
  const rec = ensureSessionRecord(key);
  rec.manualStop = true;

  if (rec.sock) {
    try {
      if (rec.status === 'connected' && typeof rec.sock.logout === 'function') {
        await rec.sock.logout();
      }
    } catch {
      // ignore logout error during disconnect
    }
    closeSocketQuietly(rec);
  }

  const dir = getUserSessionDir(key, deps.baseDir || BASE_SESSIONS_DIR);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  rec.status = 'disconnected';
  rec.qrDataUrl = null;
  rec.pairingCode = null;
  rec.phone = null;
  rec.error = null;

  return getStatus(key);
}

async function sendPersonalAlert(userId, email) {
  const key = sanitizeUserId(userId);
  const rec = sessions.get(key);
  if (!rec || rec.status !== 'connected' || !rec.sock) {
    return {
      success: false,
      waMessageId: null,
      error: 'Personal WhatsApp is not connected.'
    };
  }

  const jid = toSelfJid(rec.sock.user?.id || rec.phone);
  if (!jid) {
    return {
      success: false,
      waMessageId: null,
      error: 'Connected WhatsApp JID is unavailable.'
    };
  }

  const text = whatsappService.formatFixedAlert(email);
  try {
    const sent = await rec.sock.sendMessage(jid, { text });
    return {
      success: true,
      waMessageId: sent?.key?.id || `wa-web-${Date.now()}`,
      error: null
    };
  } catch (err) {
    return {
      success: false,
      waMessageId: null,
      error: err && err.message ? err.message : 'Failed to send via personal WhatsApp.'
    };
  }
}

module.exports = {
  BASE_SESSIONS_DIR,
  sanitizeUserId,
  getUserSessionDir,
  extractPhoneFromJid,
  toSelfJid,
  getStatus,
  isConnected,
  startQrSession,
  requestPairingCode,
  disconnect,
  sendPersonalAlert
};
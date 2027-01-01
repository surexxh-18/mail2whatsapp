const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const whatsappWebService = require('../services/whatsappWebService');
const emailProcessor = require('../services/emailProcessor');
const userRepository = require('../repositories/userRepository');
const { getJwtSecret } = require('../middleware/auth');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('Personal WhatsApp Web (QR & Pairing Code + Fallback)', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm2w-waweb-'));
  });

  afterEach(async () => {
    await whatsappWebService.disconnect(88, { baseDir: tmpDir }).catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('validates phone and generates QR and 8-digit pairing code with mocked Baileys', async () => {
    const fakeEvents = new Map();
    const fakeSock = {
      user: { id: '919876543210:12@s.whatsapp.net' },
      authState: { creds: { registered: false } },
      ev: {
        on: (ev, fn) => fakeEvents.set(ev, fn),
        removeAllListeners: () => fakeEvents.clear()
      },
      requestPairingCode: async () => 'ABCD-1234',
      sendMessage: async (jid, content) => ({ key: { id: `sent-${jid}-${content.text.length}` } }),
      logout: async () => {},
      end: () => {}
    };

    const mockBaileys = {
      default: () => {
        setTimeout(() => {
          const cb = fakeEvents.get('connection.update');
          if (cb) cb({ qr: 'mock-qr-payload-string' });
        }, 30);
        return fakeSock;
      },
      useMultiFileAuthState: async () => ({ state: {}, saveCreds: async () => {} }),
      DisconnectReason: { loggedOut: 401 },
      fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
      Browsers: { ubuntu: (name) => [name, 'Chrome', '1.0'] }
    };

    const qrRes = await whatsappWebService.startQrSession(88, {
      baseDir: tmpDir,
      baileys: mockBaileys
    });
    assert.equal(qrRes.status, 'qr');
    assert.ok(qrRes.qrDataUrl && qrRes.qrDataUrl.startsWith('data:image/png;base64,'));

    // Invalid phone rejected
    await assert.rejects(
      () => whatsappWebService.requestPairingCode(88, '123', { baseDir: tmpDir, baileys: mockBaileys }),
      /Valid E\.164/
    );

    const pairRes = await whatsappWebService.requestPairingCode(88, '+919876543210', {
      baseDir: tmpDir,
      baileys: mockBaileys
    });
    assert.equal(pairRes.status, 'pairing');
    assert.equal(pairRes.pairingCode, 'ABCD-1234');
    assert.equal(pairRes.phone, '+919876543210');

    // Simulate connection open -> Message Yourself JID works
    const connUpdate = fakeEvents.get('connection.update');
    await connUpdate({ connection: 'open' });
    assert.equal(whatsappWebService.isConnected(88), true);

    const sendRes = await whatsappWebService.sendPersonalAlert(88, {
      sender: 'hr@college.edu',
      subject: 'Interview Call',
      body: 'Join tomorrow at 10 AM.'
    });
    assert.equal(sendRes.success, true);
    assert.ok(sendRes.waMessageId.includes('919876543210@s.whatsapp.net'));

    const disc = await whatsappWebService.disconnect(88, { baseDir: tmpDir });
    assert.equal(disc.status, 'disconnected');
    assert.equal(whatsappWebService.isConnected(88), false);
  });

  it('prefers personal WhatsApp Web when connected and falls back to Twilio when disconnected', async () => {
    let twilioCalls = 0;
    const mockTwilio = {
      sendAlert: async () => {
        twilioCalls += 1;
        return { success: true, waMessageId: 'SM_TWILIO_FALLBACK', error: null };
      }
    };

    const personalConnected = {
      isConnected: () => true,
      sendPersonalAlert: async () => ({
        success: true,
        waMessageId: 'WA_WEB_PRIMARY',
        error: null
      })
    };

    const primaryRes = await emailProcessor.deliverAlertWithFallback({
      userId: 5,
      phone: '+919876543210',
      outboundEmail: { sender: 'a@b.com', subject: 'Hi', body: 'Body' },
      whatsappWeb: personalConnected,
      whatsapp: mockTwilio
    });
    assert.equal(primaryRes.success, true);
    assert.equal(primaryRes.waMessageId, 'WA_WEB_PRIMARY');
    assert.equal(twilioCalls, 0);

    const personalDisconnected = {
      isConnected: () => false,
      sendPersonalAlert: async () => ({ success: false, waMessageId: null, error: 'not connected' })
    };
    const fallbackRes = await emailProcessor.deliverAlertWithFallback({
      userId: 5,
      phone: '+919876543210',
      outboundEmail: { sender: 'a@b.com', subject: 'Hi', body: 'Body' },
      whatsappWeb: personalDisconnected,
      whatsapp: mockTwilio
    });
    assert.equal(fallbackRes.success, true);
    assert.equal(fallbackRes.waMessageId, 'SM_TWILIO_FALLBACK');
    assert.equal(twilioCalls, 1);
  });

  it('exposes /api/whatsapp/connect/* routes behind JWT auth', async () => {
    const origFindById = userRepository.findById;
    userRepository.findById = async (id) => ({
      id,
      name: 'WA User',
      email: 'wa@example.com',
      whatsappNumber: '+919876543210'
    });
    const { server, baseUrl } = await startTestServer();
    try {
      const unauth = await fetch(`${baseUrl}/api/whatsapp/connect/status`);
      assert.equal(unauth.status, 401);

      const token = jwt.sign({ userId: 88, email: 'wa@example.com' }, getJwtSecret(), {
        expiresIn: '1h'
      });
      const res = await fetch(`${baseUrl}/api/whatsapp/connect/status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.data.status, 'disconnected');
    } finally {
      userRepository.findById = origFindById;
      server.close();
    }
  });
});
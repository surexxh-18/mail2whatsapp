const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');

describe('GET /api/status', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('returns 200 with uptimeSeconds and serverTime', async () => {
    const res = await fetch(`${baseUrl}/api/status`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(typeof body.data.uptimeSeconds, 'number');
    assert.equal(Number.isInteger(body.data.uptimeSeconds), true);
    assert.ok(body.data.uptimeSeconds >= 0);

    assert.equal(typeof body.data.serverTime, 'string');
    assert.equal(Number.isNaN(Date.parse(body.data.serverTime)), false);
  });
});

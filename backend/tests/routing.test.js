const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const routingService = require('../services/routingService');
const routingRepository = require('../repositories/routingRepository');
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

describe('Role-Based Email Routing', () => {
  const roles = [
    { id: 1, roleName: 'HR', whatsappNumber: '+919000000001', isDefault: false, enabled: true },
    { id: 2, roleName: 'Manager', whatsappNumber: '+919000000002', isDefault: true, enabled: true },
    { id: 3, roleName: 'Finance', whatsappNumber: '+919000000001', isDefault: false, enabled: true }, // same phone as HR to test dedup
    { id: 4, roleName: 'DisabledRole', whatsappNumber: '+919000000004', isDefault: false, enabled: false }
  ];

  const rules = [
    { id: 10, roleId: 1, matchType: 'keyword', matchValue: 'leave, resume', priorityOrder: 1, enabled: true },
    { id: 11, roleId: 2, matchType: 'priority', matchValue: 'HIGH', priorityOrder: 2, enabled: true },
    { id: 12, roleId: 3, matchType: 'sender', matchValue: 'billing@vendor.example', priorityOrder: 3, enabled: true },
    { id: 13, roleId: 1, matchType: 'domain', matchValue: '@college.edu', priorityOrder: 4, enabled: true },
    { id: 14, roleId: 4, matchType: 'keyword', matchValue: 'leave', priorityOrder: 5, enabled: true }
  ];

  it('matches keyword, priority, sender, domain, deduplicates phone numbers, and falls back to default', () => {
    // Keyword 'leave' + HIGH priority -> HR + Manager (disabled role ignored)
    const hrAndManager = routingService.resolveRoutingTargets({
      email: { sender: 'emp@company.com', subject: 'Urgent leave request', body: 'Need leave tomorrow' },
      priority: 'HIGH',
      roles,
      rules,
      fallbackNumber: '+919999999999'
    });
    assert.deepEqual(
      hrAndManager.targets.map((t) => t.roleName),
      ['HR', 'Manager']
    );
    assert.equal(hrAndManager.matchedRoleLabel, 'HR, Manager');

    // Domain match -> HR
    const domainRes = routingService.resolveRoutingTargets({
      email: { sender: 'Dean <dean@college.edu>', subject: 'Schedule', body: 'Update' },
      priority: 'MEDIUM',
      roles,
      rules,
      fallbackNumber: '+919999999999'
    });
    assert.deepEqual(domainRes.targets.map((t) => t.roleName), ['HR']);

    // Duplicate number removal: HR (+919000000001) & Finance (+919000000001) both match -> only 1 target!
    const dedupRes = routingService.resolveRoutingTargets({
      email: { sender: 'billing@vendor.example', subject: 'Resume & Invoice', body: 'Attached resume' },
      priority: 'MEDIUM',
      roles,
      rules,
      fallbackNumber: '+919999999999'
    });
    assert.equal(dedupRes.targets.length, 1);

    // No match -> falls back to default role (Manager)
    const defaultFallback = routingService.resolveRoutingTargets({
      email: { sender: 'other@example.com', subject: 'General note', body: 'Hello' },
      priority: 'LOW',
      roles,
      rules,
      fallbackNumber: '+919999999999'
    });
    assert.deepEqual(defaultFallback.targets.map((t) => t.roleName), ['Manager']);

    // No default role -> falls back to user's own WhatsApp number
    const userFallback = routingService.resolveRoutingTargets({
      email: { sender: 'other@example.com', subject: 'General note', body: 'Hello' },
      priority: 'LOW',
      roles: [],
      rules: [],
      fallbackNumber: '+919999999999'
    });
    assert.equal(userFallback.targets[0].whatsappNumber, '+919999999999');
    assert.equal(userFallback.matchedRoleLabel, null);
  });

  it('serves /api/routing/roles and /api/routing/rules behind JWT auth', async () => {
    const origFindById = userRepository.findById;
    const origListRoles = routingRepository.listRoles;
    const origListRules = routingRepository.listRules;

    userRepository.findById = async (id) => ({ id, name: 'R', email: 'r@example.com', whatsappNumber: '+919999999999' });
    routingRepository.listRoles = async () => roles;
    routingRepository.listRules = async () => rules;

    const { server, baseUrl } = await startTestServer();
    try {
      const unauth = await fetch(`${baseUrl}/api/routing/roles`);
      assert.equal(unauth.status, 401);

      const token = jwt.sign({ userId: 1, email: 'r@example.com' }, getJwtSecret(), { expiresIn: '1h' });
      const r1 = await fetch(`${baseUrl}/api/routing/roles`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(r1.status, 200);
      const d1 = await r1.json();
      assert.equal(d1.data.roles.length, 4);

      const r2 = await fetch(`${baseUrl}/api/routing/rules`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(r2.status, 200);
      const d2 = await r2.json();
      assert.equal(d2.data.rules.length, 5);
    } finally {
      userRepository.findById = origFindById;
      routingRepository.listRoles = origListRoles;
      routingRepository.listRules = origListRules;
      server.close();
    }
  });
});
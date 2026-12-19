const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'postman', 'collections', 'SignalOps API');
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(path.join(root, '.resources'), { recursive: true });

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const safe = (s) => s.replace(/[\/\\:*?"<>|]/g, '-');

const beforeScript = `const csrf = pm.collectionVariables.get('csrf_token');
if (csrf && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(pm.request.method)) {
  pm.request.headers.upsert({ key: 'X-CSRF-Token', value: csrf });
}`;

fs.writeFileSync(
  path.join(root, '.resources', 'definition.yaml'),
  `$kind: collection
name: SignalOps API
description: |-
  Incident and alert management API (Express + MongoDB). Auth uses an httpOnly session cookie plus a CSRF token.
  Run Auth / Login first: it stores the CSRF token in the collection variable csrf_token, and a collection pre-request script sends it as X-CSRF-Token on state-changing requests.
  Alert ingestion (POST /alerts/ingest) uses a per-service API key (X-Service-Key) instead of a user session.
variables:
  - key: base_url
    value: 'http://localhost:5000/api/v1'
  - key: csrf_token
    value: ''
  - key: service_api_key
    value: ''
  - key: user_id
    value: ''
  - key: service_id
    value: ''
  - key: alert_id
    value: ''
  - key: incident_id
    value: ''
  - key: policy_id
    value: ''
  - key: notification_id
    value: ''
scripts:
  - type: 'http:beforeRequest'
    language: text/javascript
    code: |-
${beforeScript.split('\n').map((l) => '      ' + l).join('\n')}
`
);

const J = (o) => JSON.stringify(o, null, 2);
const pw = 'ChangeMe#12345';

const folders = {
  Health: [
    ['Health check', 'GET', '/health'],
  ],
  Auth: [
    ['Bootstrap status', 'GET', '/auth/bootstrap-status'],
    ['Bootstrap first admin', 'POST', '/auth/bootstrap', {
      body: { organizationName: 'Acme Corp', organizationSlug: 'acme', adminName: 'Admin User', adminEmail: 'admin@example.com', adminPassword: pw },
      headers: { 'X-Bootstrap-Token': '' }, disabledHeaders: ['X-Bootstrap-Token'] }],
    ['Login', 'POST', '/auth/login', {
      body: { email: 'admin@example.com', password: pw },
      test: `pm.test('Login succeeds', () => pm.response.to.have.status(200));
const json = pm.response.json();
if (json && json.data && json.data.csrfToken) {
  pm.collectionVariables.set('csrf_token', json.data.csrfToken);
}` }],
    ['Logout', 'POST', '/auth/logout'],
    ['Get current session', 'GET', '/auth/me'],
    ['Change password', 'PATCH', '/auth/change-password', { body: { currentPassword: pw, newPassword: 'NewPassw0rd#2026' } }],
  ],
  Organizations: [
    ['Get current organization', 'GET', '/organizations/current'],
    ['Update current organization', 'PATCH', '/organizations/current', {
      body: { name: 'Acme Corp', settings: { deduplicationWindowMinutes: 15, correlationWindowMinutes: 60, defaultAckTimeoutMinutes: 15 } } }],
  ],
  Users: [
    ['List engineers', 'GET', '/users/engineers'],
    ['List users', 'GET', '/users', { query: [['role', 'ENGINEER', true], ['status', 'ACTIVE', true], ['search', '', true], ['page', '1', false], ['limit', '20', false], ['sort', '', true]] }],
    ['Create user', 'POST', '/users', {
      body: { name: 'Jane Engineer', email: 'jane@example.com', password: pw, role: 'ENGINEER', jobTitle: 'SRE', skills: ['kubernetes', 'postgres'] },
      test: `const json = pm.response.json();
if (json && json.data && (json.data._id || json.data.id)) pm.collectionVariables.set('user_id', json.data._id || json.data.id);` }],
    ['Get user by id', 'GET', '/users/:id', { pv: [['id', '{{user_id}}']] }],
    ['Update user', 'PATCH', '/users/:id', { pv: [['id', '{{user_id}}']], body: { name: 'Jane Engineer', role: 'MANAGER', status: 'ACTIVE', jobTitle: 'Lead SRE', skills: ['kubernetes'] } }],
  ],
  Services: [
    ['List services', 'GET', '/services', { query: [['environment', 'PRODUCTION', true], ['criticality', 'HIGH', true], ['status', 'ACTIVE', true], ['search', '', true], ['page', '1', false], ['limit', '20', false], ['sort', '', true]] }],
    ['Create service', 'POST', '/services', {
      body: { name: 'payments-api', description: 'Payments processing service', environment: 'PRODUCTION', criticality: 'HIGH', ownerId: null },
      test: `const json = pm.response.json();
if (json && json.data) {
  const svc = json.data.service || json.data;
  if (svc._id || svc.id) pm.collectionVariables.set('service_id', svc._id || svc.id);
  const key = json.data.ingestKey || json.data.apiKey || svc.ingestKey;
  if (key) pm.collectionVariables.set('service_api_key', key);
}` }],
    ['Get service by id', 'GET', '/services/:id', { pv: [['id', '{{service_id}}']] }],
    ['Update service', 'PATCH', '/services/:id', { pv: [['id', '{{service_id}}']], body: { description: 'Updated description', criticality: 'CRITICAL', status: 'ACTIVE' } }],
    ['Delete service', 'DELETE', '/services/:id', { pv: [['id', '{{service_id}}']] }],
    ['Rotate service API key', 'POST', '/services/:id/rotate-key', {
      pv: [['id', '{{service_id}}']],
      test: `const json = pm.response.json();
const key = json && json.data && (json.data.ingestKey || json.data.apiKey);
if (key) pm.collectionVariables.set('service_api_key', key);` }],
  ],
  Alerts: [
    ['Ingest alert (service API key)', 'POST', '/alerts/ingest', {
      headers: { 'X-Service-Key': '{{service_api_key}}' },
      body: { serviceId: '{{service_id}}', title: 'High error rate on checkout', description: '5xx rate above 5%', source: 'Prometheus', alertType: 'ERROR_RATE', environment: 'PRODUCTION', severity: 'CRITICAL', sourceEventId: 'evt-1001', occurredAt: '2026-12-18T11:00:00Z', metadata: { region: 'us-east-1' } } }],
    ['Submit manual alert', 'POST', '/alerts/manual', {
      body: { serviceId: '{{service_id}}', title: 'Manual alert: elevated latency', description: 'Reported by on-call', source: 'Manual Console', environment: 'PRODUCTION', severity: 'HIGH' },
      test: `const json = pm.response.json();
const a = json && json.data && (json.data.alert || json.data);
if (a && (a._id || a.id)) pm.collectionVariables.set('alert_id', a._id || a.id);` }],
    ['List alerts', 'GET', '/alerts', { query: [['serviceId', '', true], ['environment', 'PRODUCTION', true], ['severity', 'CRITICAL', true], ['status', 'ACTIVE', true], ['search', '', true], ['from', '', true], ['to', '', true], ['page', '1', false], ['limit', '20', false], ['sort', '', true]] }],
    ['Get alert by id', 'GET', '/alerts/:id', { pv: [['id', '{{alert_id}}']] }],
    ['Get alert events', 'GET', '/alerts/:id/events', { pv: [['id', '{{alert_id}}']] }],
  ],
  Incidents: [
    ['List incidents', 'GET', '/incidents', {
      query: [['serviceId', '', true], ['assignedTo', '', true], ['environment', 'PRODUCTION', true], ['severity', 'CRITICAL', true], ['priority', 'P1', true], ['status', 'OPEN', true], ['search', '', true], ['from', '', true], ['to', '', true], ['page', '1', false], ['limit', '20', false], ['sort', '', true]],
      test: `const json = pm.response.json();
const items = json && json.data && (json.data.items || json.data.incidents || json.data);
if (Array.isArray(items) && items[0] && (items[0]._id || items[0].id)) pm.collectionVariables.set('incident_id', items[0]._id || items[0].id);` }],
    ['Get incident by id', 'GET', '/incidents/:id', { pv: [['id', '{{incident_id}}']] }],
    ['Get incident recommendations', 'GET', '/incidents/:id/recommendations', { pv: [['id', '{{incident_id}}']] }],
    ['Assign incident', 'PATCH', '/incidents/:id/assign', { pv: [['id', '{{incident_id}}']], body: { assigneeId: '{{user_id}}' } }],
    ['Acknowledge incident', 'PATCH', '/incidents/:id/acknowledge', { pv: [['id', '{{incident_id}}']], body: { note: 'Looking into it' } }],
    ['Update incident status', 'PATCH', '/incidents/:id/status', { pv: [['id', '{{incident_id}}']], body: { status: 'IN_PROGRESS', note: 'Investigating root cause' } }],
    ['Resolve incident', 'PATCH', '/incidents/:id/resolve', { pv: [['id', '{{incident_id}}']], body: { resolutionNotes: 'Rolled back faulty deployment.' } }],
  ],
  'Escalation Policies': [
    ['List escalation policies', 'GET', '/escalation-policies', {
      test: `const json = pm.response.json();
const items = json && json.data && (json.data.items || json.data.policies || json.data);
if (Array.isArray(items) && items[0] && (items[0]._id || items[0].id)) pm.collectionVariables.set('policy_id', items[0]._id || items[0].id);` }],
    ['Create escalation policy', 'POST', '/escalation-policies', {
      body: { name: 'Critical production escalation', description: 'Escalate unacknowledged P1/P2 incidents', serviceId: null, environment: 'PRODUCTION', priorities: ['P1', 'P2'], ackTimeoutMinutes: 15,
        levels: [{ level: 1, delayMinutes: 0, targetUserIds: ['{{user_id}}'] }, { level: 2, delayMinutes: 15, targetRole: 'MANAGER' }], isActive: true } }],
    ['Update escalation policy', 'PATCH', '/escalation-policies/:id', { pv: [['id', '{{policy_id}}']], body: { ackTimeoutMinutes: 20, isActive: true } }],
    ['Run escalation check', 'POST', '/escalations/check'],
  ],
  Notifications: [
    ['List notifications', 'GET', '/notifications', {
      test: `const json = pm.response.json();
const items = json && json.data && (json.data.items || json.data.notifications || json.data);
if (Array.isArray(items) && items[0] && (items[0]._id || items[0].id)) pm.collectionVariables.set('notification_id', items[0]._id || items[0].id);` }],
    ['Mark all notifications read', 'PATCH', '/notifications/read-all'],
    ['Mark notification read', 'PATCH', '/notifications/:id/read', { pv: [['id', '{{notification_id}}']] }],
  ],
  Dashboard: [
    ['Get dashboard stats', 'GET', '/dashboard/stats'],
    ['Get dashboard trends', 'GET', '/dashboard/trends'],
  ],
  'Activity Logs': [
    ['List activity logs', 'GET', '/activity-logs'],
  ],
};

let fi = 1;
for (const [folder, reqs] of Object.entries(folders)) {
  const dir = path.join(root, folder);
  fs.mkdirSync(path.join(dir, '.resources'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.resources', 'definition.yaml'), `$kind: collection\nname: ${q(folder)}\norder: ${fi * 1000}\n`);
  fi++;
  reqs.forEach(([name, method, p, o = {}], i) => {
    let y = `$kind: http-request\nname: ${q(name)}\nmethod: ${method}\n`;
    let url = `{{base_url}}${p}`;
    if (o.query) {
      const active = o.query.filter((x) => !x[2]);
      if (active.length) url += '?' + active.map((x) => `${x[0]}=${x[1]}`).join('&');
    }
    y += `url: ${q(url)}\norder: ${(i + 1) * 1000}\n`;
    const hdrs = [];
    if (o.body) hdrs.push({ key: 'Content-Type', value: 'application/json' });
    if (o.headers) for (const [k, v] of Object.entries(o.headers)) hdrs.push({ key: k, value: v, disabled: (o.disabledHeaders || []).includes(k) });
    if (hdrs.length) {
      y += 'headers:\n' + hdrs.map((h) => `  - key: ${q(h.key)}\n    value: ${q(h.value)}\n` + (h.disabled ? '    disabled: true\n' : '')).join('');
    }
    if (o.query) {
      y += 'queryParams:\n' + o.query.map((x) => `  - key: ${x[0]}\n    value: ${q(x[1])}\n` + (x[2] ? '    disabled: true\n' : '')).join('');
    }
    if (o.pv) y += 'pathVariables:\n' + o.pv.map((x) => `  - key: ${x[0]}\n    value: ${q(x[1])}\n`).join('');
    if (o.body) y += `body:\n  type: json\n  content: |-\n${J(o.body).split('\n').map((l) => '    ' + l).join('\n')}\n`;
    if (o.test) y += `scripts:\n  - type: afterResponse\n    language: text/javascript\n    code: |-\n${o.test.split('\n').map((l) => '      ' + l).join('\n')}\n`;
    fs.writeFileSync(path.join(dir, safe(name) + '.request.yaml'), y);
  });
}

fs.mkdirSync(path.join(__dirname, '..', 'postman', 'environments'), { recursive: true });
fs.writeFileSync(
  path.join(__dirname, '..', 'postman', 'environments', 'SignalOps Local.environment.yaml'),
  `name: SignalOps Local\nvalues:\n  - key: base_url\n    value: 'http://localhost:5000/api/v1'\n    enabled: true\n`
);
console.log('done');

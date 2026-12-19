const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');
const Organization = require('../src/models/Organization');
const User = require('../src/models/User');
const Alert = require('../src/models/Alert');
const AlertEvent = require('../src/models/AlertEvent');
const { ROLES } = require('../src/utils/constants');

describe('Phase 3: Services, Alert Ingestion, Deduplication & Concurrency', () => {
  const app = createApp();

  async function setupOrgAndAdmin() {
    const org = await Organization.create({ name: 'Ingest Org', slug: 'ingest-org' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);
    await User.create({
      organizationId: org._id,
      name: 'Ops Manager',
      email: 'ops@ingest.io',
      passwordHash,
      role: ROLES.MANAGER
    });

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'ops@ingest.io', password: 'StrongPassword!1' });
    const csrfToken = loginRes.body.data.csrfToken;

    return { org, agent, csrfToken };
  }

  test('Rejects browser JWT and invalid service keys on /alerts/ingest', async () => {
    const { agent } = await setupOrgAndAdmin();

    // User cookie JWT without X-Service-Key must fail
    const jwtAttempt = await agent
      .post('/api/v1/alerts/ingest')
      .send({
        serviceId: '507f1f77bcf86cd799439011',
        title: 'High CPU',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'CRITICAL'
      });
    expect(jwtAttempt.status).toBe(401);
    expect(jwtAttempt.body.code).toBe('SERVICE_KEY_REQUIRED');

    const badKeyAttempt = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', 'sops_svc_invalidkey00000000000000000000')
      .send({
        serviceId: '507f1f77bcf86cd799439011',
        title: 'High CPU',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'CRITICAL'
      });
    expect(badKeyAttempt.status).toBe(401);
  });

  test('Creates service, validates payload, ingests alerts, enforces idempotency and deduplication', async () => {
    const { agent, csrfToken } = await setupOrgAndAdmin();

    const svcRes = await agent
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'checkout-api',
        description: 'Checkout microservice',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL'
      });
    expect(svcRes.status).toBe(201);
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;
    expect(ingestKey).toMatch(/^sops_svc_/);

    // Invalid payload rejected
    const invalidRes = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'Hi',
        source: 'Prometheus',
        environment: 'INVALID_ENV',
        severity: 'CRITICAL'
      });
    expect(invalidRes.status).toBe(400);

    // First valid alert
    const firstRes = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'High CPU utilization',
        description: 'CPU usage > 95%',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'HIGH',
        sourceEventId: 'evt-1001',
        occurredAt: new Date().toISOString()
      });
    expect(firstRes.status).toBe(201);
    expect(firstRes.body.data.deduplicated).toBe(false);
    expect(firstRes.body.data.alert.occurrenceCount).toBe(1);

    // Idempotent retry with exact same sourceEventId does NOT increment occurrenceCount
    const replayRes = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'High CPU utilization',
        description: 'CPU usage > 95%',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'HIGH',
        sourceEventId: 'evt-1001',
        occurredAt: new Date().toISOString()
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotent).toBe(true);
    expect(replayRes.body.data.alert.occurrenceCount).toBe(1);

    // Duplicate alert with new sourceEventId deduplicates and upgrades severity to CRITICAL
    const dupRes = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'High CPU utilization',
        description: 'CPU usage > 99%',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'CRITICAL',
        sourceEventId: 'evt-1002',
        occurredAt: new Date().toISOString()
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.deduplicated).toBe(true);
    expect(dupRes.body.data.alert.occurrenceCount).toBe(2);
    expect(dupRes.body.data.alert.severity).toBe('CRITICAL');

    // Verify alert events history preserved both occurrences
    const eventsRes = await agent.get(`/api/v1/alerts/${firstRes.body.data.alert._id}/events`);
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.data.items.length).toBe(2);
  });

  test('Handles concurrent duplicate alert ingestion safely without duplicate alert groups', async () => {
    const { agent, csrfToken } = await setupOrgAndAdmin();
    const svcRes = await agent
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'payments-worker',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL'
      });
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;

    const batch = Array.from({ length: 8 }, (_, idx) =>
      request(app)
        .post('/api/v1/alerts/ingest')
        .set('X-Service-Key', ingestKey)
        .send({
          serviceId: service._id,
          title: 'Database connection pool exhausted',
          source: 'Datadog',
          environment: 'PRODUCTION',
          severity: 'CRITICAL',
          sourceEventId: `concurrent-evt-${idx}`
        })
    );

    const results = await Promise.all(batch);
    results.forEach((r) => {
      expect([200, 201]).toContain(r.status);
    });

    const alerts = await Alert.find({ serviceId: service._id });
    expect(alerts.length).toBe(1);
    expect(alerts[0].occurrenceCount).toBe(8);

    const events = await AlertEvent.find({ serviceId: service._id });
    expect(events.length).toBe(8);
  });
});

const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');
const Organization = require('../src/models/Organization');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const { calculateIncidentPriority } = require('../src/services/priorityEngine');
const { ROLES } = require('../src/utils/constants');

describe('Phase 4: Priority Engine, Incident Correlation & Lifecycle', () => {
  const app = createApp();

  test('Priority engine calculates deterministic explainable priorities', () => {
    const p1 = calculateIncidentPriority({
      severity: 'CRITICAL',
      serviceCriticality: 'CRITICAL',
      environment: 'PRODUCTION'
    });
    expect(p1.priority).toBe('P1');
    expect(p1.explanation).toContain('PRODUCTION');

    const p2 = calculateIncidentPriority({
      severity: 'HIGH',
      serviceCriticality: 'CRITICAL',
      environment: 'PRODUCTION'
    });
    expect(p2.priority).toBe('P2');

    const p3 = calculateIncidentPriority({
      severity: 'MEDIUM',
      serviceCriticality: 'MEDIUM',
      environment: 'STAGING'
    });
    expect(p3.priority).toBe('P3');

    const p4 = calculateIncidentPriority({
      severity: 'LOW',
      serviceCriticality: 'LOW',
      environment: 'DEVELOPMENT'
    });
    expect(p4.priority).toBe('P4');
  });

  test('Correlates related alerts into one incident and enforces lifecycle transitions', async () => {
    const org = await Organization.create({ name: 'Incident Org', slug: 'incident-org' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);

    await User.create({
      organizationId: org._id,
      name: 'Lead Manager',
      email: 'lead@inc.io',
      passwordHash,
      role: ROLES.MANAGER
    });
    const engineer = await User.create({
      organizationId: org._id,
      name: 'OnCall Engineer',
      email: 'eng@inc.io',
      passwordHash,
      role: ROLES.ENGINEER
    });

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'lead@inc.io', password: 'StrongPassword!1' });
    const csrfToken = loginRes.body.data.csrfToken;

    const svcRes = await agent
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'auth-gateway',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL',
        ownerId: engineer._id.toString()
      });
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;

    // Alert 1 -> creates INC-0001 with P2 (HIGH severity on CRITICAL PROD)
    const alert1 = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'Elevated 5xx latency',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'HIGH',
        sourceEventId: 'inc-evt-1'
      });
    expect(alert1.status).toBe(201);
    const incidentId = alert1.body.data.incidentId;
    expect(incidentId).toBeTruthy();

    // Alert 2 (different title/type, same service & env within window) -> correlates & upgrades to P1!
    const alert2 = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'Service unreachable health check failure',
        source: 'Pingdom',
        environment: 'PRODUCTION',
        severity: 'CRITICAL',
        sourceEventId: 'inc-evt-2'
      });
    expect(alert2.status).toBe(201);
    expect(alert2.body.data.incidentId).toBe(incidentId);

    const incDetail = await agent.get(`/api/v1/incidents/${incidentId}`);
    expect(incDetail.status).toBe(200);
    expect(incDetail.body.data.incident.incidentNumber).toBe('INC-0001');
    expect(incDetail.body.data.incident.priority).toBe('P1');
    expect(incDetail.body.data.incident.alertCount).toBe(2);

    // Recommendations list engineer first (service owner)
    const recRes = await agent.get(`/api/v1/incidents/${incidentId}/recommendations`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.items[0].user.id).toBe(engineer._id.toString());
    expect(recRes.body.data.items[0].isServiceOwner).toBe(true);

    // Assign incident
    const assignRes = await agent
      .patch(`/api/v1/incidents/${incidentId}/assign`)
      .set('X-CSRF-Token', csrfToken)
      .send({ assigneeId: engineer._id.toString() });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.incident.assignedTo._id).toBe(engineer._id.toString());

    // Invalid transition: OPEN -> IN_PROGRESS must be rejected
    const badStatus = await agent
      .patch(`/api/v1/incidents/${incidentId}/status`)
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'IN_PROGRESS' });
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.code).toBe('INVALID_STATE_TRANSITION');

    // Invalid transition: OPEN -> RESOLVED must be rejected
    const badResolve = await agent
      .patch(`/api/v1/incidents/${incidentId}/resolve`)
      .set('X-CSRF-Token', csrfToken)
      .send({ resolutionNotes: 'Attempted premature resolve' });
    expect(badResolve.status).toBe(400);

    // Valid transition: OPEN -> ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED
    const ackRes = await agent
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('X-CSRF-Token', csrfToken)
      .send({ note: 'Investigating gateway pods' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.incident.status).toBe('ACKNOWLEDGED');

    const progRes = await agent
      .patch(`/api/v1/incidents/${incidentId}/status`)
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'IN_PROGRESS', note: 'Rolling back faulty deploy' });
    expect(progRes.status).toBe(200);
    expect(progRes.body.data.incident.status).toBe('IN_PROGRESS');

    const resolveRes = await agent
      .patch(`/api/v1/incidents/${incidentId}/resolve`)
      .set('X-CSRF-Token', csrfToken)
      .send({ resolutionNotes: 'Rolled back deployment v2.14.0; error rate returned to 0%.' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.incident.status).toBe('RESOLVED');
    expect(resolveRes.body.data.incident.resolvedAt).toBeTruthy();

    const incidentsInDb = await Incident.find({ organizationId: org._id });
    expect(incidentsInDb.length).toBe(1);
  });

  test('Prevents duplicate incidents under concurrent alert ingestion', async () => {
    const org = await Organization.create({ name: 'Race Org', slug: 'race-org' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);
    await User.create({
      organizationId: org._id,
      name: 'Admin',
      email: 'admin@race.io',
      passwordHash,
      role: ROLES.ADMIN
    });

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@race.io', password: 'StrongPassword!1' });
    const csrfToken = loginRes.body.data.csrfToken;

    const svcRes = await agent
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'billing-core',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL'
      });
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;

    const requests = Array.from({ length: 6 }, (_, i) =>
      request(app)
        .post('/api/v1/alerts/ingest')
        .set('X-Service-Key', ingestKey)
        .send({
          serviceId: service._id,
          title: `Failure signal #${i}`,
          source: 'CloudWatch',
          environment: 'PRODUCTION',
          severity: 'CRITICAL',
          sourceEventId: `race-evt-${i}`
        })
    );

    await Promise.all(requests);

    const incidents = await Incident.find({ organizationId: org._id, serviceId: service._id });
    expect(incidents.length).toBe(1);
    expect(incidents[0].alertCount).toBe(6);
  });
});

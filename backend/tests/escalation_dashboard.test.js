const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');
const Organization = require('../src/models/Organization');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Notification = require('../src/models/Notification');
const EscalationEvent = require('../src/models/EscalationEvent');
const ActivityLog = require('../src/models/ActivityLog');
const { evaluateEscalations } = require('../src/services/escalationService');
const { ROLES } = require('../src/utils/constants');

describe('Phase 5: Escalation, Notifications, Audit Logs & Dashboard', () => {
  const app = createApp();

  async function seedTwoOrgs() {
    const orgA = await Organization.create({ name: 'Alpha Ops', slug: 'alpha-ops' });
    const orgB = await Organization.create({ name: 'Beta Ops', slug: 'beta-ops' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);

    const adminA = await User.create({
      organizationId: orgA._id,
      name: 'Alpha Admin',
      email: 'admin@alpha.io',
      passwordHash,
      role: ROLES.ADMIN
    });
    const managerA = await User.create({
      organizationId: orgA._id,
      name: 'Alpha Manager',
      email: 'mgr@alpha.io',
      passwordHash,
      role: ROLES.MANAGER
    });
    const adminB = await User.create({
      organizationId: orgB._id,
      name: 'Beta Admin',
      email: 'admin@beta.io',
      passwordHash,
      role: ROLES.ADMIN
    });

    const agentA = request.agent(app);
    const loginA = await agentA
      .post('/api/v1/auth/login')
      .send({ email: 'admin@alpha.io', password: 'StrongPassword!1' });

    const mgrAgentA = request.agent(app);
    const mgrLoginA = await mgrAgentA
      .post('/api/v1/auth/login')
      .send({ email: 'mgr@alpha.io', password: 'StrongPassword!1' });

    const agentB = request.agent(app);
    await agentB
      .post('/api/v1/auth/login')
      .send({ email: 'admin@beta.io', password: 'StrongPassword!1' });

    return {
      orgA,
      orgB,
      adminA,
      managerA,
      adminB,
      agentA,
      csrfA: loginA.body.data.csrfToken,
      mgrAgentA,
      mgrCsrfA: mgrLoginA.body.data.csrfToken,
      agentB
    };
  }

  test('Escalates eligible unacknowledged incidents, prevents duplicates, and stops after acknowledgement', async () => {
    const { orgA, managerA, agentA, csrfA, mgrAgentA, mgrCsrfA } = await seedTwoOrgs();

    // Create escalation policy (ackTimeoutMinutes = 5)
    const policyRes = await agentA
      .post('/api/v1/escalation-policies')
      .set('X-CSRF-Token', csrfA)
      .send({
        name: 'Fast P1 Escalation',
        priorities: ['P1'],
        ackTimeoutMinutes: 5,
        levels: [
          { level: 1, delayMinutes: 0, targetUserIds: [managerA._id.toString()], targetRole: 'MANAGER' },
          { level: 2, delayMinutes: 10, targetRole: 'ADMIN' }
        ]
      });
    expect(policyRes.status).toBe(201);

    const svcRes = await agentA
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfA)
      .send({
        name: 'core-api',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL'
      });
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;

    const alertRes = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'API Outage',
        source: 'Datadog',
        environment: 'PRODUCTION',
        severity: 'CRITICAL',
        sourceEventId: 'esc-evt-1'
      });
    const incidentId = alertRes.body.data.incidentId;

    // Not eligible immediately (0 minutes elapsed)
    const earlyCheck = await evaluateEscalations({ organizationId: orgA._id, now: new Date() });
    expect(earlyCheck.escalatedCount).toBe(0);

    // Eligible at +6 minutes -> Level 1 triggered
    const t6 = new Date(Date.now() + 6 * 60 * 1000);
    const level1Run = await evaluateEscalations({ organizationId: orgA._id, now: t6 });
    expect(level1Run.escalatedCount).toBe(1);
    expect(level1Run.events[0].level).toBe(1);

    // Duplicate check at +7 minutes must NOT escalate Level 1 again or Level 2 prematurely
    const t7 = new Date(Date.now() + 7 * 60 * 1000);
    const repeatRun = await evaluateEscalations({ organizationId: orgA._id, now: t7 });
    expect(repeatRun.escalatedCount).toBe(0);

    // Manager received internal escalation notification
    const notifRes = await mgrAgentA.get('/api/v1/notifications');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.unreadCount).toBeGreaterThanOrEqual(1);
    const escalatedNotif = notifRes.body.data.items.find((n) => n.type === 'INCIDENT_ESCALATED');
    expect(escalatedNotif).toBeTruthy();

    const countSpy = jest.spyOn(Notification, 'countDocuments');
    try {
      const unreadRes = await mgrAgentA.get('/api/v1/notifications?unreadOnly=true&limit=1');
      expect(unreadRes.status).toBe(200);
      expect(unreadRes.body.data.pagination.total).toBe(unreadRes.body.data.unreadCount);
      expect(unreadRes.body.data.items).toHaveLength(1);
      expect(countSpy).toHaveBeenCalledTimes(1);
    } finally {
      countSpy.mockRestore();
    }

    // Mark notification as read
    const readRes = await mgrAgentA
      .patch(`/api/v1/notifications/${escalatedNotif._id}/read`)
      .set('X-CSRF-Token', mgrCsrfA);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.notification.isRead).toBe(true);

    // Acknowledge incident -> stops further escalation even at +30 minutes
    const ackRes = await mgrAgentA
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('X-CSRF-Token', mgrCsrfA)
      .send({ note: 'Acknowledged after L1 escalation' });
    expect(ackRes.status).toBe(200);

    const t30 = new Date(Date.now() + 30 * 60 * 1000);
    const afterAckRun = await evaluateEscalations({ organizationId: orgA._id, now: t30 });
    expect(afterAckRun.escalatedCount).toBe(0);

    const escalations = await EscalationEvent.find({ incidentId });
    expect(escalations.length).toBe(1);
  });

  test('Dashboard computes real DB statistics with date filtering and organization scoping', async () => {
    const { orgA, agentA, csrfA, agentB } = await seedTwoOrgs();

    const svcRes = await agentA
      .post('/api/v1/services')
      .set('X-CSRF-Token', csrfA)
      .send({
        name: 'orders-svc',
        environment: 'PRODUCTION',
        criticality: 'CRITICAL'
      });
    const service = svcRes.body.data.service;
    const ingestKey = svcRes.body.data.ingestKey;

    const ingest = await request(app)
      .post('/api/v1/alerts/ingest')
      .set('X-Service-Key', ingestKey)
      .send({
        serviceId: service._id,
        title: 'Orders DB latency',
        source: 'Prometheus',
        environment: 'PRODUCTION',
        severity: 'CRITICAL',
        sourceEventId: 'dash-1'
      });
    const incidentId = ingest.body.data.incidentId;

    // Org A sees 1 open incident, 0 resolved, null avgResolutionTimeMinutes
    const statsBefore = await agentA.get('/api/v1/dashboard/stats');
    expect(statsBefore.status).toBe(200);
    expect(statsBefore.body.data.summary.openIncidents).toBe(1);
    expect(statsBefore.body.data.summary.criticalIncidents).toBe(1);
    expect(statsBefore.body.data.summary.resolvedIncidents).toBe(0);
    expect(statsBefore.body.data.summary.avgResolutionTimeMinutes).toBeNull();

    // Org B sees 0 incidents (strict org isolation)
    const statsOrgB = await agentB.get('/api/v1/dashboard/stats');
    expect(statsOrgB.status).toBe(200);
    expect(statsOrgB.body.data.summary.openIncidents).toBe(0);
    expect(statsOrgB.body.data.summary.totalAlerts).toBe(0);

    // Move Org A incident through ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED
    await agentA
      .patch(`/api/v1/incidents/${incidentId}/acknowledge`)
      .set('X-CSRF-Token', csrfA)
      .send({});
    await agentA
      .patch(`/api/v1/incidents/${incidentId}/status`)
      .set('X-CSRF-Token', csrfA)
      .send({ status: 'IN_PROGRESS' });
    await agentA
      .patch(`/api/v1/incidents/${incidentId}/resolve`)
      .set('X-CSRF-Token', csrfA)
      .send({ resolutionNotes: 'Added missing index on orders table' });

    const statsAfter = await agentA.get('/api/v1/dashboard/stats');
    expect(statsAfter.body.data.summary.openIncidents).toBe(0);
    expect(statsAfter.body.data.summary.resolvedIncidents).toBe(1);
    expect(statsAfter.body.data.summary.avgResolutionTimeMinutes).not.toBeNull();

    // Date filter in the past excludes today's records
    const pastFilter = await agentA.get(
      '/api/v1/dashboard/stats?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z'
    );
    expect(pastFilter.body.data.summary.totalIncidents).toBe(0);

    // Trends endpoint returns real bucketed timeline
    const trendsRes = await agentA.get('/api/v1/dashboard/trends');
    expect(trendsRes.status).toBe(200);
    expect(trendsRes.body.data.timeline.length).toBeGreaterThanOrEqual(1);

    // Audit log immutability check
    const logsRes = await agentA.get('/api/v1/activity-logs');
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.items.length).toBeGreaterThan(0);

    await expect(
      ActivityLog.updateOne({ organizationId: orgA._id }, { $set: { description: 'tampered' } })
    ).rejects.toThrow(/immutable/i);
    await expect(ActivityLog.deleteMany({ organizationId: orgA._id })).rejects.toThrow(/immutable/i);
  });
});

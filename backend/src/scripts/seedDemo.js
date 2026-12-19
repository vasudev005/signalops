const bcrypt = require('bcryptjs');
const { getEnvConfig } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const Organization = require('../models/Organization');
const User = require('../models/User');
const Service = require('../models/Service');
const AlertEvent = require('../models/AlertEvent');
const Incident = require('../models/Incident');
const EscalationPolicy = require('../models/EscalationPolicy');
const { createService } = require('../services/serviceService');
const { processAlertIngestion } = require('../services/alertService');
const incidentService = require('../services/incidentService');
require('../services/notificationService');
const { ROLES, USER_STATUS, ENVIRONMENTS, CRITICALITY, SEVERITY, INCIDENT_STATUS } = require('../utils/constants');
const { generateRandomToken } = require('../utils/crypto');
const { passwordSchema } = require('../validators/authValidators');

async function seedDemo({ password = process.env.SEED_DEFAULT_PASSWORD || `${generateRandomToken(6)}!Aa1` } = {}) {
  passwordSchema.parse(password);

  let organization = await Organization.findOne({ slug: 'acme-sre' });
  if (!organization) {
    organization = await Organization.create({
      name: 'Acme Core Reliability',
      slug: 'acme-sre',
      settings: {
        deduplicationWindowMinutes: 15,
        correlationWindowMinutes: 60,
        defaultAckTimeoutMinutes: 15
      }
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const upsertUser = async (email, data) =>
    User.findOneAndUpdate(
      { email },
      {
        $set: {
          organizationId: organization._id,
          email,
          passwordHash,
          status: USER_STATUS.ACTIVE,
          ...data
        }
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

  const users = {};
  const userSpecs = [
    {
      key: 'admin',
      email: 'aanya.sharma@signalops.local',
      name: 'Aanya Sharma',
      role: ROLES.ADMIN,
      jobTitle: 'Platform Administrator',
      skills: ['platform engineering', 'security', 'incident management']
    },
    {
      key: 'manager',
      email: 'rohan.mehta@signalops.local',
      name: 'Rohan Mehta',
      role: ROLES.MANAGER,
      jobTitle: 'SRE Incident Manager',
      skills: ['incident command', 'observability', 'cloud operations']
    },
    {
      key: 'manager2',
      email: 'kavya.iyer@signalops.local',
      name: 'Kavya Iyer',
      role: ROLES.MANAGER,
      jobTitle: 'Engineering Operations Manager',
      skills: ['reliability', 'on-call operations', 'service ownership']
    },
    {
      key: 'engineer1',
      email: 'aarav.joshi@signalops.local',
      name: 'Aarav Joshi',
      role: ROLES.ENGINEER,
      jobTitle: 'Senior Site Reliability Engineer',
      skills: ['payments', 'nodejs', 'redis']
    },
    {
      key: 'engineer2',
      email: 'ananya.desai@signalops.local',
      name: 'Ananya Desai',
      role: ROLES.ENGINEER,
      jobTitle: 'Identity Platform Engineer',
      skills: ['identity', 'oauth', 'kubernetes']
    },
    {
      key: 'engineer3',
      email: 'ishaan.kapoor@signalops.local',
      name: 'Ishaan Kapoor',
      role: ROLES.ENGINEER,
      jobTitle: 'Data Platform Engineer',
      skills: ['data pipelines', 'postgres', 'terraform']
    },
    {
      key: 'engineer4',
      email: 'meera.iyer@signalops.local',
      name: 'Meera Iyer',
      role: ROLES.ENGINEER,
      jobTitle: 'Backend Engineer',
      skills: ['messaging', 'python', 'monitoring']
    }
  ];

  for (const spec of userSpecs) {
    const { key, email, ...data } = spec;
    users[key] = await upsertUser(email, data);
  }

  const serviceSpecs = [
    {
      key: 'checkout',
      name: 'checkout-gateway',
      description: 'Customer payment and checkout API tier',
      environment: ENVIRONMENTS.PRODUCTION,
      criticality: CRITICALITY.CRITICAL,
      ownerId: users.engineer1._id
    },
    {
      key: 'identity',
      name: 'identity-auth-service',
      description: 'Single sign-on and session token issuance',
      environment: ENVIRONMENTS.PRODUCTION,
      criticality: CRITICALITY.HIGH,
      ownerId: users.engineer2._id
    },
    {
      key: 'analytics',
      name: 'analytics-pipeline',
      description: 'Batch telemetry aggregation workers',
      environment: ENVIRONMENTS.STAGING,
      criticality: CRITICALITY.MEDIUM,
      ownerId: users.engineer3._id
    },
    {
      key: 'notifications',
      name: 'customer-notifications',
      description: 'Customer email and in-app notification delivery',
      environment: ENVIRONMENTS.PRODUCTION,
      criticality: CRITICALITY.MEDIUM,
      ownerId: users.engineer4._id
    }
  ];

  const services = {};
  for (const spec of serviceSpecs) {
    let service = await Service.findOne({ organizationId: organization._id, name: spec.name });
    if (!service) {
      const payload = {
        name: spec.name,
        description: spec.description,
        environment: spec.environment,
        criticality: spec.criticality,
        ownerId: spec.ownerId
      };
      const result = await createService({
        organizationId: organization._id,
        actor: users.admin,
        payload
      });
      service = result.service;
    } else if (service.ownerId?.toString() !== spec.ownerId.toString()) {
      service.ownerId = spec.ownerId;
      await service.save();
    }
    services[spec.key] = service;
  }

  let policy = await EscalationPolicy.findOne({
    organizationId: organization._id,
    name: 'Production Critical SLA Policy'
  });
  if (!policy) {
    policy = await EscalationPolicy.create({
      organizationId: organization._id,
      name: 'Production Critical SLA Policy',
      description: 'Escalates unacknowledged P1 and P2 production incidents to SRE management.',
      priorities: ['P1', 'P2'],
      ackTimeoutMinutes: 10,
      levels: [
        { level: 1, delayMinutes: 0, targetUserIds: [users.manager._id], targetRole: ROLES.MANAGER },
        { level: 2, delayMinutes: 15, targetUserIds: [users.admin._id], targetRole: ROLES.ADMIN }
      ],
      isActive: true
    });
  }

  const incidentSpecs = [
    {
      service: services.checkout,
      sourceEventId: 'signalops-demo-checkout-001',
      title: 'Payment gateway 5xx spike',
      description: 'Upstream processor timeout rate exceeded 8% over 5 minutes.',
      environment: ENVIRONMENTS.PRODUCTION,
      severity: SEVERITY.CRITICAL,
      targetStatus: INCIDENT_STATUS.OPEN,
      assignee: users.engineer1
    },
    {
      service: services.identity,
      sourceEventId: 'signalops-demo-identity-001',
      title: 'Elevated authentication latency',
      description: 'Login requests are exceeding the 2 second service-level objective.',
      environment: ENVIRONMENTS.PRODUCTION,
      severity: SEVERITY.HIGH,
      targetStatus: INCIDENT_STATUS.ACKNOWLEDGED,
      assignee: users.engineer2
    },
    {
      service: services.analytics,
      sourceEventId: 'signalops-demo-analytics-001',
      title: 'Telemetry consumer backlog growing',
      description: 'Staging event consumers are falling behind the incoming message rate.',
      environment: ENVIRONMENTS.STAGING,
      severity: SEVERITY.MEDIUM,
      targetStatus: INCIDENT_STATUS.IN_PROGRESS,
      assignee: users.engineer3
    },
    {
      service: services.notifications,
      sourceEventId: 'signalops-demo-notifications-001',
      title: 'Notification delivery retries recovered',
      description: 'A transient provider timeout was resolved after retry backoff.',
      environment: ENVIRONMENTS.PRODUCTION,
      severity: SEVERITY.LOW,
      targetStatus: INCIDENT_STATUS.RESOLVED,
      assignee: users.engineer4
    }
  ];

  for (const spec of incidentSpecs) {
    const existingEvent = await AlertEvent.findOne({
      organizationId: organization._id,
      serviceId: spec.service._id,
      sourceEventId: spec.sourceEventId
    });
    let incident;
    if (existingEvent) {
      incident = await Incident.findOne({
        _id: existingEvent.incidentId,
        organizationId: organization._id
      });
      if (!incident) {
        throw new Error(`Demo alert ${spec.sourceEventId} exists without its incident.`);
      }
    } else {
      const result = await processAlertIngestion({
        organization,
        service: spec.service,
        payload: {
          serviceId: spec.service._id.toString(),
          title: spec.title,
          description: spec.description,
          source: 'SignalOps Demo Monitor',
          environment: spec.environment,
          severity: spec.severity,
          sourceEventId: spec.sourceEventId
        },
        actorType: 'SERVICE_API'
      });
      const incidentId = result.incident?._id || result.incidentId;
      if (!incidentId) {
        throw new Error(`Demo alert ${spec.sourceEventId} did not create an incident.`);
      }
      incident = await Incident.findOne({ _id: incidentId, organizationId: organization._id });
    }

    if (!incident) {
      throw new Error(`Demo alert ${spec.sourceEventId} did not create an incident.`);
    }

    if (!incident.assignedTo) {
      await incidentService.assignIncident({
        organizationId: organization._id,
        actor: users.admin,
        incidentId: incident._id,
        assigneeId: spec.assignee._id
      });
    }

    if (
      incident.status === INCIDENT_STATUS.OPEN &&
      spec.targetStatus !== INCIDENT_STATUS.OPEN
    ) {
      await incidentService.acknowledgeIncident({
        organizationId: organization._id,
        actor: users.manager,
        incidentId: incident._id,
        note: 'Acknowledged as part of the demo workflow.'
      });
    }
    incident = await Incident.findById(incident._id);
    if (
      incident.status === INCIDENT_STATUS.ACKNOWLEDGED &&
      [INCIDENT_STATUS.IN_PROGRESS, INCIDENT_STATUS.RESOLVED].includes(spec.targetStatus)
    ) {
      await incidentService.updateIncidentStatus({
        organizationId: organization._id,
        actor: users.manager,
        incidentId: incident._id,
        status: INCIDENT_STATUS.IN_PROGRESS,
        note: 'Investigation started as part of the demo workflow.'
      });
    }
    incident = await Incident.findById(incident._id);
    if (
      incident.status === INCIDENT_STATUS.IN_PROGRESS &&
      spec.targetStatus === INCIDENT_STATUS.RESOLVED
    ) {
      await incidentService.resolveIncident({
        organizationId: organization._id,
        actor: users.manager,
        incidentId: incident._id,
        resolutionNotes: 'Provider recovered; retry queue drained and delivery verified.'
      });
    }
  }

  return {
    organization,
    users,
    services,
    policy,
    password
  };
}

async function run() {
  const config = getEnvConfig();
  if (config.isProd) {
    throw new Error('Demo data seeding is disabled in production.');
  }
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI must be configured in .env before seeding.');
  }

  const password = process.env.SEED_DEFAULT_PASSWORD || `${generateRandomToken(6)}!Aa1`;
  passwordSchema.parse(password);
  await connectDB(config.mongoUri);
  try {
    const seeded = await seedDemo({ password });
    // eslint-disable-next-line no-console
    console.log(`[seed:demo] Demo organization "${seeded.organization.name}" is ready.`);
    // eslint-disable-next-line no-console
    console.log('[seed:demo] Demo accounts:');
    Object.values(seeded.users).forEach((user) => {
      // eslint-disable-next-line no-console
      console.log(`  ${user.role.padEnd(8)} ${user.email}`);
    });
    if (!process.env.SEED_DEFAULT_PASSWORD) {
      // eslint-disable-next-line no-console
      console.log(`[seed:demo] Generated demo password: ${password}`);
    }
    // eslint-disable-next-line no-console
    console.log('[seed:demo] Seeded 4 services, 4 incidents (OPEN, ACKNOWLEDGED, IN_PROGRESS, RESOLVED), and an escalation policy.');
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  run().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[seed:demo] Failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { seedDemo };

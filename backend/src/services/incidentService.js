const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Alert = require('../models/Alert');
const AlertEvent = require('../models/AlertEvent');
const Counter = require('../models/Counter');
const User = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const alertService = require('./alertService');
const { recordAudit } = require('./auditService');
const { calculateIncidentPriority, pickHigherPriority, PRIORITY_RANK } = require('./priorityEngine');
const {
  INCIDENT_STATUS,
  VALID_INCIDENT_TRANSITIONS,
  ALERT_STATUS,
  USER_STATUS,
  ROLES,
  NOTIFICATION_TYPES
} = require('../utils/constants');
const { NotFoundError, ValidationError, AppError } = require('../utils/errors');
const { parsePagination, buildPaginationMeta, parseSort } = require('../utils/pagination');

const SEVERITY_RANK = Object.freeze({
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4
});

function pickHigherSeverity(a, b) {
  return (SEVERITY_RANK[a] || 0) >= (SEVERITY_RANK[b] || 0) ? a : b;
}

// Notification hook registered by notificationService in Phase 5
let notificationHook = null;
function registerNotificationHook(fn) {
  notificationHook = fn;
}

async function emitNotification(payload) {
  if (notificationHook) {
    await notificationHook(payload);
  }
}

async function getNextIncidentNumber(organizationId) {
  const counter = await Counter.findOneAndUpdate(
    { organizationId, key: 'incident' },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `INC-${String(counter.seq).padStart(4, '0')}`;
}

async function correlateAlertToIncident({
  organization,
  service,
  alert,
  isDuplicateAlert,
  actorType = 'SERVICE_API',
  actor = null
}) {
  const organizationId = organization._id;
  const now = new Date();
  const correlationWindowMinutes =
    (organization.settings && organization.settings.correlationWindowMinutes) || 60;
  const correlationWindowExpiresAt = new Date(
    now.getTime() + correlationWindowMinutes * 60 * 1000
  );

  // If the alert is already linked to a non-resolved incident, update it directly
  if (alert.incidentId) {
    const linked = await Incident.findOne({
      _id: alert.incidentId,
      organizationId,
      status: { $ne: INCIDENT_STATUS.RESOLVED }
    });
    if (linked) {
      const nextSeverity = pickHigherSeverity(linked.severity, alert.severity);
      const priorityCalc = calculateIncidentPriority({
        severity: nextSeverity,
        serviceCriticality: service.criticality,
        environment: alert.environment,
        correlatedAlertCount: linked.alertCount
      });
      const nextPriority = pickHigherPriority(linked.priority, priorityCalc.priority);

      const updateFields = {
        lastActivityAt: now,
        severity: nextSeverity
      };
      if (nextPriority !== linked.priority) {
        updateFields.priority = nextPriority;
        updateFields.priorityReason = priorityCalc.explanation;
      }

      return Incident.findByIdAndUpdate(
        linked._id,
        {
          $inc: { totalAlertOccurrences: 1 },
          $set: updateFields
        },
        { new: true }
      );
    }
  }

  // Close expired correlation windows or resolved incidents before matching
  await Incident.updateMany(
    {
      organizationId,
      serviceId: service._id,
      environment: alert.environment,
      isCorrelating: true,
      $or: [
        { status: INCIDENT_STATUS.RESOLVED },
        { correlationWindowExpiresAt: { $lte: now } }
      ]
    },
    { $set: { isCorrelating: false } }
  );

  for (let retry = 0; retry < 4; retry += 1) {
    const existing = await Incident.findOne({
      organizationId,
      serviceId: service._id,
      environment: alert.environment,
      isCorrelating: true,
      status: { $ne: INCIDENT_STATUS.RESOLVED }
    });

    if (existing) {
      const isSameAlertAlreadyCounted =
        alert.incidentId && alert.incidentId.toString() === existing._id.toString();

      const nextAlertCount = isSameAlertAlreadyCounted
        ? existing.alertCount
        : existing.alertCount + 1;
      const nextSeverity = pickHigherSeverity(existing.severity, alert.severity);
      const priorityCalc = calculateIncidentPriority({
        severity: nextSeverity,
        serviceCriticality: service.criticality,
        environment: alert.environment,
        correlatedAlertCount: nextAlertCount
      });
      const nextPriority = pickHigherPriority(existing.priority, priorityCalc.priority);
      const priorityUpgraded = nextPriority !== existing.priority;

      const updated = await Incident.findByIdAndUpdate(
        existing._id,
        {
          $inc: {
            totalAlertOccurrences: 1,
            ...(isSameAlertAlreadyCounted ? {} : { alertCount: 1 })
          },
          $set: {
            lastActivityAt: now,
            correlationWindowExpiresAt,
            severity: nextSeverity,
            ...(priorityUpgraded
              ? { priority: nextPriority, priorityReason: priorityCalc.explanation }
              : {})
          }
        },
        { new: true }
      );

      if (!isDuplicateAlert && !isSameAlertAlreadyCounted) {
        await recordAudit({
          organizationId,
          actorId: actor ? actor._id : null,
          actorType,
          actorName: actor ? actor.name : `Service:${service.name}`,
          action: 'INCIDENT_CORRELATED',
          resourceType: 'INCIDENT',
          resourceId: updated._id.toString(),
          description: `Correlated alert "${alert.title}" into ${updated.incidentNumber}`,
          metadata: {
            incidentNumber: updated.incidentNumber,
            alertId: alert._id.toString(),
            alertCount: updated.alertCount,
            priorityUpgraded
          }
        });
      }

      if (priorityUpgraded) {
        await recordAudit({
          organizationId,
          actorId: actor ? actor._id : null,
          actorType: 'SYSTEM',
          actorName: 'Priority Engine',
          action: 'INCIDENT_PRIORITY_UPGRADED',
          resourceType: 'INCIDENT',
          resourceId: updated._id.toString(),
          description: `Upgraded ${updated.incidentNumber} priority to ${updated.priority}: ${updated.priorityReason}`,
          metadata: {
            incidentNumber: updated.incidentNumber,
            priority: updated.priority
          }
        });
      }

      return updated;
    }

    // No open correlating incident found; attempt atomic creation
    const incidentNumber = await getNextIncidentNumber(organizationId);
    const priorityCalc = calculateIncidentPriority({
      severity: alert.severity,
      serviceCriticality: service.criticality,
      environment: alert.environment,
      correlatedAlertCount: 1
    });

    try {
      const created = await Incident.create({
        organizationId,
        incidentNumber,
        title: alert.title,
        description: alert.description || `Triggered by alert from ${alert.source}`,
        serviceId: service._id,
        environment: alert.environment,
        severity: alert.severity,
        priority: priorityCalc.priority,
        priorityReason: priorityCalc.explanation,
        status: INCIDENT_STATUS.OPEN,
        alertCount: 1,
        totalAlertOccurrences: 1,
        lastActivityAt: now,
        correlationWindowExpiresAt,
        isCorrelating: true
      });

      await recordAudit({
        organizationId,
        actorId: actor ? actor._id : null,
        actorType,
        actorName: actor ? actor.name : `Service:${service.name}`,
        action: 'INCIDENT_CREATED',
        resourceType: 'INCIDENT',
        resourceId: created._id.toString(),
        description: `Created ${created.priority} incident ${created.incidentNumber}: "${created.title}"`,
        metadata: {
          incidentNumber: created.incidentNumber,
          serviceId: service._id.toString(),
          serviceName: service.name,
          environment: created.environment,
          priority: created.priority,
          priorityRule: priorityCalc.ruleId,
          alertId: alert._id.toString()
        }
      });

      if (created.priority === 'P1') {
        await emitNotification({
          organizationId,
          type: NOTIFICATION_TYPES.CRITICAL_INCIDENT,
          incident: created,
          service,
          title: `Critical P1 Incident ${created.incidentNumber}`,
          message: `${created.title} on ${service.name} (${created.environment}) requires immediate triage.`
        });
      }

      return created;
    } catch (err) {
      if (err && err.code === 11000 && retry < 3) {
        // Concurrent request created the correlating incident; retry loop will attach to it
        continue;
      }
      throw err;
    }
  }

  throw new Error('Failed to correlate alert into incident after concurrent retries');
}

// Register correlation hook with alertService
alertService.registerCorrelationHook(correlateAlertToIncident);

async function listIncidents(organizationId, query = {}) {
  const filter = { organizationId };
  if (query.serviceId) filter.serviceId = query.serviceId;
  if (query.assignedTo) filter.assignedTo = query.assignedTo;
  if (query.environment) filter.environment = query.environment;
  if (query.severity) filter.severity = query.severity;
  if (query.priority) filter.priority = query.priority;
  if (query.status) filter.status = query.status;

  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) filter.createdAt.$lte = new Date(query.to);
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { incidentNumber: { $regex: escaped, $options: 'i' } },
      { title: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } }
    ];
  }

  const { page, limit, skip } = parsePagination(query);
  const sort = parseSort(
    query.sort,
    ['createdAt', 'lastActivityAt', 'priority', 'status', 'incidentNumber'],
    { createdAt: -1 }
  );

  const [items, total] = await Promise.all([
    Incident.find(filter)
      .populate('serviceId', 'name environment criticality ownerId')
      .populate('assignedTo', 'name email role jobTitle')
      .populate('acknowledgedBy', 'name email')
      .populate('resolvedBy', 'name email')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Incident.countDocuments(filter)
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

async function getIncidentById({ organizationId, incidentId }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const incident = await Incident.findOne({ _id: incidentId, organizationId })
    .populate('serviceId', 'name description environment criticality ownerId status')
    .populate('assignedTo', 'name email role jobTitle')
    .populate('acknowledgedBy', 'name email role')
    .populate('inProgressBy', 'name email role')
    .populate('resolvedBy', 'name email role');

  if (!incident) {
    throw new NotFoundError('Incident not found');
  }

  const [alerts, alertEvents, timeline] = await Promise.all([
    Alert.find({ organizationId, incidentId: incident._id }).sort({ lastSeenAt: -1 }),
    AlertEvent.find({ organizationId, incidentId: incident._id })
      .sort({ ingestedAt: -1 })
      .limit(50),
    ActivityLog.find({
      organizationId,
      resourceType: { $in: ['INCIDENT', 'ESCALATION'] },
      resourceId: incident._id.toString()
    }).sort({ createdAt: -1 })
  ]);

  let escalations = [];
  if (mongoose.models.EscalationEvent) {
    escalations = await mongoose.models.EscalationEvent.find({
      organizationId,
      incidentId: incident._id
    })
      .populate('notifiedUserIds', 'name email role')
      .sort({ level: 1, triggeredAt: 1 });
  }

  return {
    incident,
    alerts,
    alertEvents,
    timeline,
    escalations
  };
}

async function getAssignmentRecommendations({ organizationId, incidentId }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const incident = await Incident.findOne({ _id: incidentId, organizationId }).populate('serviceId');
  if (!incident) {
    throw new NotFoundError('Incident not found');
  }

  const activeUsers = await User.find({
    organizationId,
    status: USER_STATUS.ACTIVE,
    role: { $in: [ROLES.ENGINEER, ROLES.MANAGER, ROLES.ADMIN] }
  });

  const workloadAgg = await Incident.aggregate([
    {
      $match: {
        organizationId: new mongoose.Types.ObjectId(organizationId),
        assignedTo: { $ne: null },
        status: { $ne: INCIDENT_STATUS.RESOLVED }
      }
    },
    {
      $group: {
        _id: '$assignedTo',
        activeCount: { $sum: 1 },
        p1Count: { $sum: { $cond: [{ $eq: ['$priority', 'P1'] }, 1, 0] } }
      }
    }
  ]);

  const workloadMap = new Map(workloadAgg.map((row) => [row._id.toString(), row]));
  const serviceOwnerId =
    incident.serviceId && incident.serviceId.ownerId
      ? incident.serviceId.ownerId.toString()
      : null;

  const recommendations = activeUsers.map((user) => {
    const wl = workloadMap.get(user._id.toString()) || { activeCount: 0, p1Count: 0 };
    const isServiceOwner = serviceOwnerId === user._id.toString();
    const score =
      wl.activeCount * 10 +
      wl.p1Count * 15 -
      (isServiceOwner ? 25 : 0) -
      (user.role === ROLES.ENGINEER ? 5 : 0);

    const reasons = [];
    if (isServiceOwner) reasons.push('Service owner');
    reasons.push(`${wl.activeCount} active incident(s)`);
    if (user.role === ROLES.ENGINEER) reasons.push('On-call engineering role');

    return {
      user: user.toSafeObject(),
      activeIncidents: wl.activeCount,
      criticalActiveIncidents: wl.p1Count,
      isServiceOwner,
      score,
      reason: reasons.join(' · ')
    };
  });

  recommendations.sort((a, b) => a.score - b.score);
  return recommendations;
}

async function assignIncident({ organizationId, actor, incidentId, assigneeId }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const [incident, assignee] = await Promise.all([
    Incident.findOne({ _id: incidentId, organizationId }),
    User.findOne({ _id: assigneeId, organizationId })
  ]);

  if (!incident) {
    throw new NotFoundError('Incident not found');
  }
  if (!assignee) {
    throw new ValidationError('Assignee does not belong to this organization');
  }
  if (assignee.status !== USER_STATUS.ACTIVE) {
    throw new ValidationError('Cannot assign incident to an inactive user');
  }

  const previousAssigneeId = incident.assignedTo ? incident.assignedTo.toString() : null;
  const isReassignment = Boolean(previousAssigneeId && previousAssigneeId !== assignee._id.toString());

  incident.assignedTo = assignee._id;
  incident.assignedAt = new Date();
  incident.lastActivityAt = new Date();
  await incident.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: isReassignment ? 'INCIDENT_REASSIGNED' : 'INCIDENT_ASSIGNED',
    resourceType: 'INCIDENT',
    resourceId: incident._id.toString(),
    description: isReassignment
      ? `Reassigned ${incident.incidentNumber} to ${assignee.name}`
      : `Assigned ${incident.incidentNumber} to ${assignee.name}`,
    metadata: {
      incidentNumber: incident.incidentNumber,
      previousAssigneeId,
      assigneeId: assignee._id.toString(),
      assigneeEmail: assignee.email
    }
  });

  await emitNotification({
    organizationId,
    type: isReassignment ? NOTIFICATION_TYPES.INCIDENT_REASSIGNED : NOTIFICATION_TYPES.INCIDENT_ASSIGNED,
    incident,
    recipientIds: [assignee._id],
    title: `${incident.incidentNumber} ${isReassignment ? 'reassigned' : 'assigned'} to you`,
    message: `${actor.name} ${isReassignment ? 'reassigned' : 'assigned'} ${incident.priority} incident "${incident.title}" to you.`
  });

  return Incident.findById(incident._id)
    .populate('serviceId', 'name environment criticality ownerId')
    .populate('assignedTo', 'name email role jobTitle');
}

async function acknowledgeIncident({ organizationId, actor, incidentId, note = '' }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const incident = await Incident.findOne({ _id: incidentId, organizationId });
  if (!incident) {
    throw new NotFoundError('Incident not found');
  }

  const allowedNext = VALID_INCIDENT_TRANSITIONS[incident.status] || [];
  if (!allowedNext.includes(INCIDENT_STATUS.ACKNOWLEDGED)) {
    throw new AppError(
      `Cannot acknowledge incident in ${incident.status} status. Only OPEN incidents can be acknowledged.`,
      400,
      'INVALID_STATE_TRANSITION'
    );
  }

  const now = new Date();
  incident.status = INCIDENT_STATUS.ACKNOWLEDGED;
  incident.acknowledgedBy = actor._id;
  incident.acknowledgedAt = now;
  incident.lastActivityAt = now;
  if (!incident.assignedTo) {
    incident.assignedTo = actor._id;
    incident.assignedAt = now;
  }
  await incident.save();

  await Alert.updateMany(
    { organizationId, incidentId: incident._id, status: ALERT_STATUS.ACTIVE },
    { $set: { status: ALERT_STATUS.ACKNOWLEDGED } }
  );

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'INCIDENT_ACKNOWLEDGED',
    resourceType: 'INCIDENT',
    resourceId: incident._id.toString(),
    description: `${actor.name} acknowledged ${incident.incidentNumber}${note ? `: ${note}` : ''}`,
    metadata: { incidentNumber: incident.incidentNumber, note }
  });

  await emitNotification({
    organizationId,
    type: NOTIFICATION_TYPES.INCIDENT_ACKNOWLEDGED,
    incident,
    actorId: actor._id,
    title: `${incident.incidentNumber} acknowledged`,
    message: `${actor.name} acknowledged "${incident.title}".`
  });

  return Incident.findById(incident._id)
    .populate('serviceId', 'name environment criticality ownerId')
    .populate('assignedTo', 'name email role jobTitle')
    .populate('acknowledgedBy', 'name email');
}

async function updateIncidentStatus({ organizationId, actor, incidentId, status, note = '' }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const incident = await Incident.findOne({ _id: incidentId, organizationId });
  if (!incident) {
    throw new NotFoundError('Incident not found');
  }

  const allowedNext = VALID_INCIDENT_TRANSITIONS[incident.status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      `Invalid status transition from ${incident.status} to ${status}`,
      400,
      'INVALID_STATE_TRANSITION'
    );
  }

  const now = new Date();
  const previousStatus = incident.status;
  incident.status = status;
  incident.lastActivityAt = now;

  if (status === INCIDENT_STATUS.IN_PROGRESS) {
    incident.inProgressBy = actor._id;
    incident.inProgressAt = now;
  }

  await incident.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'INCIDENT_STATUS_UPDATED',
    resourceType: 'INCIDENT',
    resourceId: incident._id.toString(),
    description: `Changed ${incident.incidentNumber} status from ${previousStatus} to ${status}${note ? `: ${note}` : ''}`,
    metadata: { incidentNumber: incident.incidentNumber, previousStatus, status, note }
  });

  return Incident.findById(incident._id)
    .populate('serviceId', 'name environment criticality ownerId')
    .populate('assignedTo', 'name email role jobTitle')
    .populate('acknowledgedBy', 'name email')
    .populate('inProgressBy', 'name email');
}

async function resolveIncident({ organizationId, actor, incidentId, resolutionNotes }) {
  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    throw new NotFoundError('Incident not found');
  }

  const incident = await Incident.findOne({ _id: incidentId, organizationId });
  if (!incident) {
    throw new NotFoundError('Incident not found');
  }

  const allowedNext = VALID_INCIDENT_TRANSITIONS[incident.status] || [];
  if (!allowedNext.includes(INCIDENT_STATUS.RESOLVED)) {
    throw new AppError(
      `Cannot resolve incident in ${incident.status} status. Incident must move to IN_PROGRESS before resolution.`,
      400,
      'INVALID_STATE_TRANSITION'
    );
  }

  const now = new Date();
  incident.status = INCIDENT_STATUS.RESOLVED;
  incident.isCorrelating = false;
  incident.resolvedBy = actor._id;
  incident.resolvedAt = now;
  incident.resolutionNotes = resolutionNotes;
  incident.lastActivityAt = now;
  await incident.save();

  await Alert.updateMany(
    { organizationId, incidentId: incident._id },
    { $set: { status: ALERT_STATUS.RESOLVED, isOpenForDedup: false } }
  );

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'INCIDENT_RESOLVED',
    resourceType: 'INCIDENT',
    resourceId: incident._id.toString(),
    description: `${actor.name} resolved ${incident.incidentNumber}: ${resolutionNotes}`,
    metadata: { incidentNumber: incident.incidentNumber, resolutionNotes }
  });

  await emitNotification({
    organizationId,
    type: NOTIFICATION_TYPES.INCIDENT_RESOLVED,
    incident,
    actorId: actor._id,
    title: `${incident.incidentNumber} resolved`,
    message: `${actor.name} resolved "${incident.title}".`
  });

  return Incident.findById(incident._id)
    .populate('serviceId', 'name environment criticality ownerId')
    .populate('assignedTo', 'name email role jobTitle')
    .populate('acknowledgedBy', 'name email')
    .populate('inProgressBy', 'name email')
    .populate('resolvedBy', 'name email');
}

module.exports = {
  PRIORITY_RANK,
  registerNotificationHook,
  correlateAlertToIncident,
  listIncidents,
  getIncidentById,
  getAssignmentRecommendations,
  assignIncident,
  acknowledgeIncident,
  updateIncidentStatus,
  resolveIncident
};

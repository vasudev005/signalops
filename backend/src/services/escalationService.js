const mongoose = require('mongoose');
const EscalationPolicy = require('../models/EscalationPolicy');
const EscalationEvent = require('../models/EscalationEvent');
const Incident = require('../models/Incident');
const Service = require('../models/Service');
const User = require('../models/User');
const { recordAudit } = require('./auditService');
const { createNotificationsForUsers } = require('./notificationService');
const { INCIDENT_STATUS, USER_STATUS, NOTIFICATION_TYPES } = require('../utils/constants');
const { NotFoundError, ValidationError, ConflictError } = require('../utils/errors');

async function validatePolicyReferences(organizationId, payload) {
  if (payload.serviceId) {
    const svc = await Service.findOne({ _id: payload.serviceId, organizationId });
    if (!svc) {
      throw new ValidationError('Referenced service does not exist in this organization');
    }
  }

  if (payload.levels) {
    const seenLevels = new Set();
    const userIds = [];
    for (const lvl of payload.levels) {
      if (seenLevels.has(lvl.level)) {
        throw new ValidationError(`Duplicate escalation level ${lvl.level}`);
      }
      seenLevels.add(lvl.level);
      if (Array.isArray(lvl.targetUserIds)) {
        userIds.push(...lvl.targetUserIds);
      }
    }

    if (userIds.length > 0) {
      const uniqueIds = [...new Set(userIds.map(String))];
      const validUsersCount = await User.countDocuments({
        _id: { $in: uniqueIds },
        organizationId
      });
      if (validUsersCount !== uniqueIds.length) {
        throw new ValidationError('One or more escalation target users do not exist in this organization');
      }
    }
  }
}

async function listPolicies(organizationId) {
  return EscalationPolicy.find({ organizationId })
    .populate('serviceId', 'name environment criticality')
    .populate('levels.targetUserIds', 'name email role')
    .sort({ createdAt: -1 });
}

async function createPolicy({ organizationId, actor, payload }) {
  await validatePolicyReferences(organizationId, payload);

  const existing = await EscalationPolicy.findOne({ organizationId, name: payload.name });
  if (existing) {
    throw new ConflictError('An escalation policy with this name already exists');
  }

  const sortedLevels = [...payload.levels].sort((a, b) => a.level - b.level);

  const policy = await EscalationPolicy.create({
    organizationId,
    name: payload.name,
    description: payload.description || '',
    serviceId: payload.serviceId || null,
    environment: payload.environment || null,
    priorities: payload.priorities,
    ackTimeoutMinutes: payload.ackTimeoutMinutes,
    levels: sortedLevels,
    isActive: payload.isActive !== undefined ? payload.isActive : true
  });

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'ESCALATION_POLICY_CREATED',
    resourceType: 'ESCALATION_POLICY',
    resourceId: policy._id.toString(),
    description: `Created escalation policy "${policy.name}" (${policy.ackTimeoutMinutes}m ack timeout)`,
    metadata: {
      priorities: policy.priorities,
      ackTimeoutMinutes: policy.ackTimeoutMinutes,
      levelsCount: policy.levels.length
    }
  });

  return EscalationPolicy.findById(policy._id)
    .populate('serviceId', 'name environment criticality')
    .populate('levels.targetUserIds', 'name email role');
}

async function updatePolicy({ organizationId, actor, policyId, payload }) {
  if (!mongoose.Types.ObjectId.isValid(policyId)) {
    throw new NotFoundError('Escalation policy not found');
  }

  const policy = await EscalationPolicy.findOne({ _id: policyId, organizationId });
  if (!policy) {
    throw new NotFoundError('Escalation policy not found');
  }

  await validatePolicyReferences(organizationId, payload);

  if (payload.name !== undefined) policy.name = payload.name;
  if (payload.description !== undefined) policy.description = payload.description;
  if (payload.serviceId !== undefined) policy.serviceId = payload.serviceId;
  if (payload.environment !== undefined) policy.environment = payload.environment;
  if (payload.priorities !== undefined) policy.priorities = payload.priorities;
  if (payload.ackTimeoutMinutes !== undefined) policy.ackTimeoutMinutes = payload.ackTimeoutMinutes;
  if (payload.levels !== undefined) {
    policy.levels = [...payload.levels].sort((a, b) => a.level - b.level);
  }
  if (payload.isActive !== undefined) policy.isActive = payload.isActive;

  await policy.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'ESCALATION_POLICY_UPDATED',
    resourceType: 'ESCALATION_POLICY',
    resourceId: policy._id.toString(),
    description: `Updated escalation policy "${policy.name}"`,
    metadata: { updatedFields: Object.keys(payload), isActive: policy.isActive }
  });

  return EscalationPolicy.findById(policy._id)
    .populate('serviceId', 'name environment criticality')
    .populate('levels.targetUserIds', 'name email role');
}

function scorePolicySpecificity(policy, incident) {
  let score = 0;
  if (policy.serviceId && policy.serviceId.toString() === incident.serviceId.toString()) {
    score += 4;
  } else if (policy.serviceId) {
    return -1;
  }

  if (policy.environment && policy.environment === incident.environment) {
    score += 2;
  } else if (policy.environment) {
    return -1;
  }

  return score;
}

async function resolveEscalationRecipients(organizationId, levelConfig) {
  const recipientIds = new Set();

  if (Array.isArray(levelConfig.targetUserIds) && levelConfig.targetUserIds.length > 0) {
    const activeUsers = await User.find({
      _id: { $in: levelConfig.targetUserIds },
      organizationId,
      status: USER_STATUS.ACTIVE
    }).select('_id');
    activeUsers.forEach((u) => recipientIds.add(u._id.toString()));
  }

  if (levelConfig.targetRole) {
    const roleUsers = await User.find({
      organizationId,
      role: levelConfig.targetRole,
      status: USER_STATUS.ACTIVE
    }).select('_id');
    roleUsers.forEach((u) => recipientIds.add(u._id.toString()));
  }

  return [...recipientIds];
}

async function evaluateEscalations({ organizationId = null, now = new Date(), actor = null } = {}) {
  const incidentFilter = {
    status: INCIDENT_STATUS.OPEN
  };
  if (organizationId) {
    incidentFilter.organizationId = organizationId;
  }

  const openIncidents = await Incident.find(incidentFilter);
  if (openIncidents.length === 0) {
    return { checkedCount: 0, escalatedCount: 0, events: [] };
  }

  const orgIds = [...new Set(openIncidents.map((i) => i.organizationId.toString()))];
  const policies = await EscalationPolicy.find({
    organizationId: { $in: orgIds },
    isActive: true
  });

  const policiesByOrg = new Map();
  for (const policy of policies) {
    const key = policy.organizationId.toString();
    if (!policiesByOrg.has(key)) policiesByOrg.set(key, []);
    policiesByOrg.get(key).push(policy);
  }

  const escalatedEvents = [];

  for (const incident of openIncidents) {
    const orgPolicies = policiesByOrg.get(incident.organizationId.toString()) || [];
    const matchingPolicies = orgPolicies
      .filter((p) => p.priorities.includes(incident.priority))
      .map((p) => ({ policy: p, score: scorePolicySpecificity(p, incident) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score);

    if (matchingPolicies.length === 0) continue;

    const { policy } = matchingPolicies[0];
    const nextLevelNumber = (incident.escalationLevel || 0) + 1;
    const levelConfig = policy.levels.find((l) => l.level === nextLevelNumber);
    if (!levelConfig) continue;

    let eligibleAt;
    if (nextLevelNumber === 1) {
      eligibleAt = new Date(
        incident.createdAt.getTime() + policy.ackTimeoutMinutes * 60 * 1000
      );
    } else {
      const baseTime = incident.lastEscalatedAt || incident.createdAt;
      const delayMins = levelConfig.delayMinutes > 0 ? levelConfig.delayMinutes : policy.ackTimeoutMinutes;
      eligibleAt = new Date(baseTime.getTime() + delayMins * 60 * 1000);
    }

    if (now < eligibleAt) continue;

    const recipientIds = await resolveEscalationRecipients(incident.organizationId, levelConfig);
    const reason = `Unacknowledged beyond ${
      nextLevelNumber === 1
        ? `${policy.ackTimeoutMinutes}m acknowledgement timeout`
        : `${levelConfig.delayMinutes || policy.ackTimeoutMinutes}m level-${nextLevelNumber} escalation delay`
    } (Policy: ${policy.name})`;

    try {
      const event = await EscalationEvent.create({
        organizationId: incident.organizationId,
        incidentId: incident._id,
        policyId: policy._id,
        level: nextLevelNumber,
        notifiedUserIds: recipientIds,
        reason,
        triggeredAt: now
      });

      await Incident.updateOne(
        { _id: incident._id, status: INCIDENT_STATUS.OPEN },
        {
          $set: {
            escalationPolicyId: policy._id,
            escalationLevel: nextLevelNumber,
            lastEscalatedAt: now,
            lastActivityAt: now
          }
        }
      );

      await recordAudit({
        organizationId: incident.organizationId,
        actorId: actor ? actor._id : null,
        actorType: actor ? 'USER' : 'SYSTEM',
        actorName: actor ? actor.name : 'Escalation Engine',
        action: 'INCIDENT_ESCALATED',
        resourceType: 'INCIDENT',
        resourceId: incident._id.toString(),
        description: `Escalated ${incident.incidentNumber} to Level ${nextLevelNumber}: ${reason}`,
        metadata: {
          incidentNumber: incident.incidentNumber,
          policyId: policy._id.toString(),
          policyName: policy.name,
          level: nextLevelNumber,
          notifiedUserCount: recipientIds.length
        }
      });

      if (recipientIds.length > 0) {
        await createNotificationsForUsers({
          organizationId: incident.organizationId,
          recipientIds,
          type: NOTIFICATION_TYPES.INCIDENT_ESCALATED,
          title: `Escalation Level ${nextLevelNumber}: ${incident.incidentNumber}`,
          message: `${incident.priority} incident "${incident.title}" remains unacknowledged. ${reason}`,
          incidentId: incident._id
        });
      }

      escalatedEvents.push(event);
    } catch (err) {
      if (err && err.code === 11000) {
        // Already escalated at this level; duplicate escalation prevented
        continue;
      }
      throw err;
    }
  }

  return {
    checkedCount: openIncidents.length,
    escalatedCount: escalatedEvents.length,
    events: escalatedEvents
  };
}

module.exports = {
  listPolicies,
  createPolicy,
  updatePolicy,
  evaluateEscalations
};

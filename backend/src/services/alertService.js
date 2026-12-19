const mongoose = require('mongoose');
const Alert = require('../models/Alert');
const AlertEvent = require('../models/AlertEvent');
const IngestIdempotency = require('../models/IngestIdempotency');
const Service = require('../models/Service');
const Organization = require('../models/Organization');
const { recordAudit, sanitizeMetadata } = require('./auditService');
const { sha256 } = require('../utils/crypto');
const { ALERT_STATUS, SERVICE_STATUS } = require('../utils/constants');
const { ForbiddenError, NotFoundError, ValidationError } = require('../utils/errors');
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

function computeAlertFingerprint({ organizationId, serviceId, environment, source, alertType, title }) {
  const normalizedKey = (alertType || title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normalizedSource = (source || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return sha256(`${organizationId}|${serviceId}|${environment}|${normalizedSource}|${normalizedKey}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIdempotentResult(organizationId, serviceId, sourceEventId) {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const record = await IngestIdempotency.findOne({ organizationId, serviceId, sourceEventId });
    if (!record) {
      return null;
    }
    if (record.status === 'COMPLETED' && record.alertId && record.alertEventId) {
      const [alert, alertEvent] = await Promise.all([
        Alert.findById(record.alertId),
        AlertEvent.findById(record.alertEventId)
      ]);
      if (alert && alertEvent) {
        return {
          alert,
          alertEvent,
          incidentId: record.incidentId || alert.incidentId || null,
          deduplicated: alertEvent.isDuplicate,
          idempotent: true
        };
      }
    }
    await sleep(40);
  }
  return null;
}

async function upsertDeduplicatedAlert({
  organizationId,
  service,
  payload,
  fingerprint,
  now,
  occurredAt,
  dedupWindowMinutes,
  createdBy
}) {
  const windowExpiresAt = new Date(now.getTime() + dedupWindowMinutes * 60 * 1000);

  // Close expired dedup windows for this fingerprint so a fresh alert group starts
  await Alert.updateMany(
    {
      organizationId,
      serviceId: service._id,
      fingerprint,
      isOpenForDedup: true,
      $or: [{ dedupWindowExpiresAt: { $lte: now } }, { status: ALERT_STATUS.RESOLVED }]
    },
    { $set: { isOpenForDedup: false } }
  );

  const filter = {
    organizationId,
    serviceId: service._id,
    fingerprint,
    isOpenForDedup: true
  };

  const buildUpdate = (existingSeverity) => ({
    $setOnInsert: {
      organizationId,
      serviceId: service._id,
      environment: payload.environment,
      title: payload.title,
      source: payload.source,
      alertType: payload.alertType || '',
      fingerprint,
      status: ALERT_STATUS.ACTIVE,
      firstSeenAt: now,
      isOpenForDedup: true,
      createdBy: createdBy || null
    },
    $inc: { occurrenceCount: 1 },
    $set: {
      lastSeenAt: now,
      latestOccurredAt: occurredAt,
      latestSourceEventId: payload.sourceEventId || null,
      description: payload.description || '',
      severity: existingSeverity ? pickHigherSeverity(existingSeverity, payload.severity) : payload.severity,
      dedupWindowExpiresAt: windowExpiresAt
    }
  });

  for (let retry = 0; retry < 3; retry += 1) {
    // Check inside retry loop so concurrent winners' severity is preserved
    const existing = await Alert.findOne(filter).select('severity');
    try {
      const result = await Alert.findOneAndUpdate(
        filter,
        buildUpdate(existing ? existing.severity : null),
        {
          new: true,
          upsert: true,
          includeResultMetadata: true
        }
      );

      const alert = result.value;
      const updatedExisting = Boolean(result.lastErrorObject && result.lastErrorObject.updatedExisting);

      // Ensure severity never downgraded during a concurrent update
      if (updatedExisting && SEVERITY_RANK[payload.severity] > SEVERITY_RANK[alert.severity]) {
        alert.severity = payload.severity;
        await alert.save();
      }

      return { alert, isDuplicate: updatedExisting };
    } catch (err) {
      if (err && err.code === 11000 && retry < 2) {
        // Concurrent insert won the race; retry to increment the winner atomically
        continue;
      }
      throw err;
    }
  }

  throw new Error('Failed to upsert deduplicated alert after concurrent retries');
}

// Optional correlation hook registered by incidentService in Phase 4
let correlationHook = null;
function registerCorrelationHook(fn) {
  correlationHook = fn;
}

async function processAlertIngestion({
  organization,
  service,
  payload,
  actorType = 'SERVICE_API',
  actor = null
}) {
  if (service.status !== SERVICE_STATUS.ACTIVE) {
    throw new ForbiddenError('Cannot ingest alerts for an inactive service', 'SERVICE_INACTIVE');
  }

  if (payload.serviceId !== service._id.toString()) {
    throw new ForbiddenError(
      'Authenticated service key does not match the payload serviceId',
      'SERVICE_KEY_MISMATCH'
    );
  }

  const now = new Date();
  const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : now;
  const organizationId = organization._id;
  const dedupWindowMinutes =
    (organization.settings && organization.settings.deduplicationWindowMinutes) || 15;

  let idempotencyDoc = null;
  if (payload.sourceEventId) {
    try {
      idempotencyDoc = await IngestIdempotency.create({
        organizationId,
        serviceId: service._id,
        sourceEventId: payload.sourceEventId,
        status: 'PROCESSING'
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const existingResult = await waitForIdempotentResult(
          organizationId,
          service._id,
          payload.sourceEventId
        );
        if (existingResult) {
          return existingResult;
        }
        // Fallback lookup directly on AlertEvent
        const existingEvent = await AlertEvent.findOne({
          organizationId,
          serviceId: service._id,
          sourceEventId: payload.sourceEventId
        });
        if (existingEvent) {
          const existingAlert = await Alert.findById(existingEvent.alertId);
          return {
            alert: existingAlert,
            alertEvent: existingEvent,
            incidentId: existingEvent.incidentId,
            deduplicated: existingEvent.isDuplicate,
            idempotent: true
          };
        }
      } else {
        throw err;
      }
    }
  }

  try {
    const fingerprint = computeAlertFingerprint({
      organizationId: organizationId.toString(),
      serviceId: service._id.toString(),
      environment: payload.environment,
      source: payload.source,
      alertType: payload.alertType,
      title: payload.title
    });

    const { alert, isDuplicate } = await upsertDeduplicatedAlert({
      organizationId,
      service,
      payload,
      fingerprint,
      now,
      occurredAt,
      dedupWindowMinutes,
      createdBy: actor ? actor._id : null
    });

    let incident = null;
    if (correlationHook) {
      incident = await correlationHook({
        organization,
        service,
        alert,
        isDuplicateAlert: isDuplicate,
        actorType,
        actor
      });
      if (incident && (!alert.incidentId || alert.incidentId.toString() !== incident._id.toString())) {
        alert.incidentId = incident._id;
        await alert.save();
      }
    }

    const alertEvent = await AlertEvent.create({
      organizationId,
      alertId: alert._id,
      serviceId: service._id,
      incidentId: incident ? incident._id : alert.incidentId || null,
      source: payload.source,
      sourceEventId: payload.sourceEventId || undefined,
      severity: payload.severity,
      environment: payload.environment,
      title: payload.title,
      description: payload.description || '',
      occurredAt,
      ingestedAt: now,
      isDuplicate,
      fingerprint,
      rawPayload: sanitizeMetadata(payload),
      createdBy: actor ? actor._id : null
    });

    if (idempotencyDoc) {
      await IngestIdempotency.updateOne(
        { _id: idempotencyDoc._id },
        {
          $set: {
            alertId: alert._id,
            alertEventId: alertEvent._id,
            incidentId: incident ? incident._id : alert.incidentId || null,
            status: 'COMPLETED'
          }
        }
      );
    }

    await recordAudit({
      organizationId,
      actorId: actor ? actor._id : null,
      actorType,
      actorName: actor ? actor.name : `Service:${service.name}`,
      action: isDuplicate ? 'ALERT_DEDUPLICATED' : 'ALERT_INGESTED',
      resourceType: 'ALERT',
      resourceId: alert._id.toString(),
      description: isDuplicate
        ? `Deduplicated alert "${alert.title}" on ${service.name} (occurrence #${alert.occurrenceCount})`
        : `Ingested new ${alert.severity} alert "${alert.title}" for ${service.name}`,
      metadata: {
        serviceId: service._id.toString(),
        environment: payload.environment,
        severity: payload.severity,
        source: payload.source,
        sourceEventId: payload.sourceEventId || null,
        occurrenceCount: alert.occurrenceCount,
        incidentId: incident ? incident._id.toString() : null
      }
    });

    return {
      alert,
      alertEvent,
      incident,
      incidentId: incident ? incident._id : alert.incidentId || null,
      deduplicated: isDuplicate,
      idempotent: false
    };
  } catch (err) {
    if (idempotencyDoc) {
      await IngestIdempotency.deleteOne({ _id: idempotencyDoc._id, status: 'PROCESSING' }).catch(() => {});
    }
    throw err;
  }
}

async function submitManualAlert({ organization, actor, payload }) {
  const service = await Service.findOne({
    _id: payload.serviceId,
    organizationId: organization._id
  });
  if (!service) {
    throw new NotFoundError('Service not found in your organization');
  }

  return processAlertIngestion({
    organization,
    service,
    payload,
    actorType: 'USER',
    actor
  });
}

async function listAlerts(organizationId, query = {}) {
  const filter = { organizationId };
  if (query.serviceId) filter.serviceId = query.serviceId;
  if (query.environment) filter.environment = query.environment;
  if (query.severity) filter.severity = query.severity;
  if (query.status) filter.status = query.status;

  if (query.from || query.to) {
    filter.lastSeenAt = {};
    if (query.from) filter.lastSeenAt.$gte = new Date(query.from);
    if (query.to) filter.lastSeenAt.$lte = new Date(query.to);
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { source: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } }
    ];
  }

  const { page, limit, skip } = parsePagination(query);
  const sort = parseSort(
    query.sort,
    ['lastSeenAt', 'firstSeenAt', 'occurrenceCount', 'severity', 'createdAt'],
    { lastSeenAt: -1 }
  );

  const [items, total] = await Promise.all([
    Alert.find(filter)
      .populate('serviceId', 'name environment criticality status')
      .populate('incidentId', 'incidentNumber title priority status')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Alert.countDocuments(filter)
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

async function getAlertById({ organizationId, alertId }) {
  if (!mongoose.Types.ObjectId.isValid(alertId)) {
    throw new NotFoundError('Alert not found');
  }

  const alert = await Alert.findOne({ _id: alertId, organizationId })
    .populate('serviceId', 'name environment criticality status ownerId')
    .populate('incidentId', 'incidentNumber title priority status assignedTo')
    .populate('createdBy', 'name email role');

  if (!alert) {
    throw new NotFoundError('Alert not found');
  }

  return alert;
}

async function listAlertEvents({ organizationId, alertId, query = {} }) {
  if (!mongoose.Types.ObjectId.isValid(alertId)) {
    throw new NotFoundError('Alert not found');
  }

  const alert = await Alert.findOne({ _id: alertId, organizationId }).select('_id');
  if (!alert) {
    throw new NotFoundError('Alert not found');
  }

  const { page, limit, skip } = parsePagination(query);
  const [items, total] = await Promise.all([
    AlertEvent.find({ organizationId, alertId: alert._id })
      .sort({ ingestedAt: -1 })
      .skip(skip)
      .limit(limit),
    AlertEvent.countDocuments({ organizationId, alertId: alert._id })
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

module.exports = {
  computeAlertFingerprint,
  registerCorrelationHook,
  processAlertIngestion,
  submitManualAlert,
  listAlerts,
  getAlertById,
  listAlertEvents
};

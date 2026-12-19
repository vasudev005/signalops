const mongoose = require('mongoose');
const Alert = require('../models/Alert');
const AlertEvent = require('../models/AlertEvent');
const Incident = require('../models/Incident');
const Service = require('../models/Service');
const { INCIDENT_STATUS, ALERT_STATUS, SERVICE_STATUS } = require('../utils/constants');

function buildBaseFilter(organizationId, query = {}, dateField = 'createdAt') {
  const filter = {
    organizationId: new mongoose.Types.ObjectId(organizationId)
  };

  if (query.serviceId && mongoose.Types.ObjectId.isValid(query.serviceId)) {
    filter.serviceId = new mongoose.Types.ObjectId(query.serviceId);
  }
  if (query.environment) {
    filter.environment = query.environment;
  }

  if (query.from || query.to) {
    filter[dateField] = {};
    if (query.from) filter[dateField].$gte = new Date(query.from);
    if (query.to) filter[dateField].$lte = new Date(query.to);
  }

  return filter;
}

async function getDashboardStats(organizationId, query = {}) {
  const alertFilter = buildBaseFilter(organizationId, query, 'lastSeenAt');
  const alertEventFilter = buildBaseFilter(organizationId, query, 'ingestedAt');
  const incidentFilter = buildBaseFilter(organizationId, query, 'createdAt');

  const serviceFilter = {
    organizationId: new mongoose.Types.ObjectId(organizationId),
    status: SERVICE_STATUS.ACTIVE
  };
  if (query.serviceId && mongoose.Types.ObjectId.isValid(query.serviceId)) {
    serviceFilter._id = new mongoose.Types.ObjectId(query.serviceId);
  }
  if (query.environment) {
    serviceFilter.environment = query.environment;
  }

  const [
    totalAlerts,
    activeAlerts,
    totalAlertEvents,
    incidentStatsAgg,
    priorityDistAgg,
    statusDistAgg,
    alertSeverityAgg,
    services,
    serviceOpenIncidentsAgg,
    serviceActiveAlertsAgg
  ] = await Promise.all([
    Alert.countDocuments(alertFilter),
    Alert.countDocuments({ ...alertFilter, status: { $ne: ALERT_STATUS.RESOLVED } }),
    AlertEvent.countDocuments(alertEventFilter),
    Incident.aggregate([
      { $match: incidentFilter },
      {
        $group: {
          _id: null,
          totalIncidents: { $sum: 1 },
          openIncidents: {
            $sum: { $cond: [{ $ne: ['$status', INCIDENT_STATUS.RESOLVED] }, 1, 0] }
          },
          unacknowledgedIncidents: {
            $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUS.OPEN] }, 1, 0] }
          },
          criticalActiveIncidents: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$status', INCIDENT_STATUS.RESOLVED] },
                    { $eq: ['$priority', 'P1'] }
                  ]
                },
                1,
                0
              ]
            }
          },
          resolvedIncidents: {
            $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUS.RESOLVED] }, 1, 0] }
          },
          avgAckMs: {
            $avg: {
              $cond: [
                { $ne: ['$acknowledgedAt', null] },
                { $subtract: ['$acknowledgedAt', '$createdAt'] },
                null
              ]
            }
          },
          avgResolutionMs: {
            $avg: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', INCIDENT_STATUS.RESOLVED] },
                    { $ne: ['$resolvedAt', null] }
                  ]
                },
                { $subtract: ['$resolvedAt', '$createdAt'] },
                null
              ]
            }
          }
        }
      }
    ]),
    Incident.aggregate([
      { $match: incidentFilter },
      { $group: { _id: '$priority', count: { $sum: 1 } } }
    ]),
    Incident.aggregate([
      { $match: incidentFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Alert.aggregate([
      { $match: alertFilter },
      { $group: { _id: '$severity', count: { $sum: 1 } } }
    ]),
    Service.find(serviceFilter).populate('ownerId', 'name email').sort({ name: 1 }),
    Incident.aggregate([
      {
        $match: {
          ...incidentFilter,
          status: { $ne: INCIDENT_STATUS.RESOLVED }
        }
      },
      {
        $group: {
          _id: '$serviceId',
          openIncidents: { $sum: 1 },
          p1Count: { $sum: { $cond: [{ $eq: ['$priority', 'P1'] }, 1, 0] } },
          p2Count: { $sum: { $cond: [{ $eq: ['$priority', 'P2'] }, 1, 0] } }
        }
      }
    ]),
    Alert.aggregate([
      {
        $match: {
          ...alertFilter,
          status: { $ne: ALERT_STATUS.RESOLVED }
        }
      },
      {
        $group: {
          _id: '$serviceId',
          activeAlerts: { $sum: 1 }
        }
      }
    ])
  ]);

  const incSummary = incidentStatsAgg[0] || {
    totalIncidents: 0,
    openIncidents: 0,
    unacknowledgedIncidents: 0,
    criticalActiveIncidents: 0,
    resolvedIncidents: 0,
    avgAckMs: null,
    avgResolutionMs: null
  };

  const toMinutes = (ms) =>
    ms === null || ms === undefined ? null : Math.round((ms / 60000) * 10) / 10;

  const priorityMap = { P1: 0, P2: 0, P3: 0, P4: 0 };
  priorityDistAgg.forEach((r) => {
    if (r._id in priorityMap) priorityMap[r._id] = r.count;
  });

  const statusMap = { OPEN: 0, ACKNOWLEDGED: 0, IN_PROGRESS: 0, RESOLVED: 0 };
  statusDistAgg.forEach((r) => {
    if (r._id in statusMap) statusMap[r._id] = r.count;
  });

  const severityMap = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  alertSeverityAgg.forEach((r) => {
    if (r._id in severityMap) severityMap[r._id] = r.count;
  });

  const svcIncMap = new Map(serviceOpenIncidentsAgg.map((r) => [r._id.toString(), r]));
  const svcAlertMap = new Map(serviceActiveAlertsAgg.map((r) => [r._id.toString(), r.activeAlerts]));

  const serviceHealth = services.map((svc) => {
    const incInfo = svcIncMap.get(svc._id.toString()) || {
      openIncidents: 0,
      p1Count: 0,
      p2Count: 0
    };
    const activeServiceAlerts = svcAlertMap.get(svc._id.toString()) || 0;

    let health = 'HEALTHY';
    if (incInfo.p1Count > 0) {
      health = 'CRITICAL';
    } else if (incInfo.openIncidents > 0 || activeServiceAlerts > 0) {
      health = 'DEGRADED';
    }

    return {
      serviceId: svc._id.toString(),
      name: svc.name,
      environment: svc.environment,
      criticality: svc.criticality,
      owner: svc.ownerId ? { id: svc.ownerId._id.toString(), name: svc.ownerId.name } : null,
      openIncidents: incInfo.openIncidents,
      activeAlerts: activeServiceAlerts,
      health
    };
  });

  return {
    summary: {
      totalAlerts,
      activeAlerts,
      totalAlertEvents,
      totalIncidents: incSummary.totalIncidents,
      openIncidents: incSummary.openIncidents,
      unacknowledgedIncidents: incSummary.unacknowledgedIncidents,
      criticalIncidents: incSummary.criticalActiveIncidents,
      resolvedIncidents: incSummary.resolvedIncidents,
      avgAcknowledgementTimeMinutes: toMinutes(incSummary.avgAckMs),
      avgResolutionTimeMinutes: toMinutes(incSummary.avgResolutionMs)
    },
    methodology: {
      avgAcknowledgementTime:
        'Mean duration (minutes) from incident creation to acknowledgement across acknowledged incidents in scope.',
      avgResolutionTime:
        'Mean duration (minutes) from incident creation to resolution across resolved incidents only.'
    },
    distributions: {
      incidentsByPriority: Object.entries(priorityMap).map(([priority, count]) => ({
        priority,
        count
      })),
      incidentsByStatus: Object.entries(statusMap).map(([status, count]) => ({
        status,
        count
      })),
      alertsBySeverity: Object.entries(severityMap).map(([severity, count]) => ({
        severity,
        count
      }))
    },
    serviceHealth
  };
}

async function getDashboardTrends(organizationId, query = {}) {
  const now = new Date();
  const defaultFrom = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
  defaultFrom.setUTCHours(0, 0, 0, 0);

  const fromDate = query.from ? new Date(query.from) : defaultFrom;
  const toDate = query.to ? new Date(query.to) : now;
  const dateFormat = query.interval === 'hour' ? '%Y-%m-%d %H:00' : '%Y-%m-%d';

  const incidentFilter = buildBaseFilter(
    organizationId,
    { ...query, from: fromDate.toISOString(), to: toDate.toISOString() },
    'createdAt'
  );
  const resolvedFilter = buildBaseFilter(
    organizationId,
    { ...query, from: fromDate.toISOString(), to: toDate.toISOString() },
    'resolvedAt'
  );
  resolvedFilter.status = INCIDENT_STATUS.RESOLVED;

  const alertEventFilter = buildBaseFilter(
    organizationId,
    { ...query, from: fromDate.toISOString(), to: toDate.toISOString() },
    'ingestedAt'
  );

  const [createdAgg, resolvedAgg, alertEventsAgg] = await Promise.all([
    Incident.aggregate([
      { $match: incidentFilter },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
          incidentsCreated: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    Incident.aggregate([
      { $match: resolvedFilter },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$resolvedAt' } },
          incidentsResolved: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    AlertEvent.aggregate([
      { $match: alertEventFilter },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$ingestedAt' } },
          alertEvents: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ])
  ]);

  const bucketMap = new Map();
  const ensureBucket = (dateKey) => {
    if (!bucketMap.has(dateKey)) {
      bucketMap.set(dateKey, {
        date: dateKey,
        incidentsCreated: 0,
        incidentsResolved: 0,
        alertEvents: 0
      });
    }
    return bucketMap.get(dateKey);
  };

  createdAgg.forEach((r) => {
    ensureBucket(r._id).incidentsCreated = r.incidentsCreated;
  });
  resolvedAgg.forEach((r) => {
    ensureBucket(r._id).incidentsResolved = r.incidentsResolved;
  });
  alertEventsAgg.forEach((r) => {
    ensureBucket(r._id).alertEvents = r.alertEvents;
  });

  const timeline = [...bucketMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    interval: query.interval === 'hour' ? 'hour' : 'day',
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
    timeline
  };
}

module.exports = {
  getDashboardStats,
  getDashboardTrends
};

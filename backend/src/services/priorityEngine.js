const {
  SEVERITY,
  CRITICALITY,
  ENVIRONMENTS,
  INCIDENT_PRIORITY
} = require('../utils/constants');

const PRIORITY_RANK = Object.freeze({
  [INCIDENT_PRIORITY.P1]: 4,
  [INCIDENT_PRIORITY.P2]: 3,
  [INCIDENT_PRIORITY.P3]: 2,
  [INCIDENT_PRIORITY.P4]: 1
});

/**
 * Deterministic rule-based triage engine.
 * Evaluates alert severity, service criticality, environment, and alert volume
 * to produce an explainable incident priority (P1-P4).
 */
function calculateIncidentPriority({
  severity,
  serviceCriticality,
  environment,
  correlatedAlertCount = 1
}) {
  const isProd = environment === ENVIRONMENTS.PRODUCTION;
  const isStaging = environment === ENVIRONMENTS.STAGING;

  // Rule 1: Critical severity affecting a critical production service -> P1
  if (
    severity === SEVERITY.CRITICAL &&
    isProd &&
    serviceCriticality === CRITICALITY.CRITICAL
  ) {
    return {
      priority: INCIDENT_PRIORITY.P1,
      ruleId: 'RULE_P1_CRITICAL_PROD_SERVICE',
      explanation:
        'P1 assigned: CRITICAL severity alert affecting a CRITICAL criticality service in PRODUCTION.'
    };
  }

  // Rule 2: Critical severity on HIGH criticality production service -> P1
  if (
    severity === SEVERITY.CRITICAL &&
    isProd &&
    serviceCriticality === CRITICALITY.HIGH
  ) {
    return {
      priority: INCIDENT_PRIORITY.P1,
      ruleId: 'RULE_P1_HIGH_PROD_OUTAGE',
      explanation:
        'P1 assigned: CRITICAL severity alert indicating major outage risk on a HIGH criticality PRODUCTION service.'
    };
  }

  // Rule 3: Multiple correlated CRITICAL alerts in production escalate to P1
  if (severity === SEVERITY.CRITICAL && isProd && correlatedAlertCount >= 3) {
    return {
      priority: INCIDENT_PRIORITY.P1,
      ruleId: 'RULE_P1_MULTI_ALERT_PROD_CRITICAL',
      explanation:
        `P1 assigned: ${correlatedAlertCount} correlated CRITICAL alerts on a PRODUCTION service indicate major impact.`
    };
  }

  // Rule 4: High severity on critical/high production service, or critical severity on non-tier-1 prod / critical staging -> P2
  if (
    (severity === SEVERITY.HIGH &&
      isProd &&
      (serviceCriticality === CRITICALITY.CRITICAL || serviceCriticality === CRITICALITY.HIGH)) ||
    (severity === SEVERITY.CRITICAL && isProd) ||
    (severity === SEVERITY.CRITICAL &&
      isStaging &&
      serviceCriticality === CRITICALITY.CRITICAL)
  ) {
    return {
      priority: INCIDENT_PRIORITY.P2,
      ruleId: 'RULE_P2_SIGNIFICANT_DEGRADATION',
      explanation: `P2 assigned: ${severity} severity on a ${serviceCriticality} criticality service in ${environment} causes significant degradation.`
    };
  }

  // Rule 5: High severity in staging/dev or lower-criticality prod, or medium severity -> P3
  if (severity === SEVERITY.HIGH || severity === SEVERITY.MEDIUM || severity === SEVERITY.CRITICAL) {
    return {
      priority: INCIDENT_PRIORITY.P3,
      ruleId: 'RULE_P3_STANDARD_OPERATIONAL_ISSUE',
      explanation: `P3 assigned: ${severity} severity issue on ${serviceCriticality} service in ${environment}.`
    };
  }

  // Rule 6: Low severity -> P4
  return {
    priority: INCIDENT_PRIORITY.P4,
    ruleId: 'RULE_P4_LOW_INFORMATIONAL',
    explanation: `P4 assigned: ${severity} severity issue on ${serviceCriticality} service in ${environment}.`
  };
}

function pickHigherPriority(currentPriority, candidatePriority) {
  return (PRIORITY_RANK[candidatePriority] || 0) > (PRIORITY_RANK[currentPriority] || 0)
    ? candidatePriority
    : currentPriority;
}

module.exports = {
  PRIORITY_RANK,
  calculateIncidentPriority,
  pickHigherPriority
};

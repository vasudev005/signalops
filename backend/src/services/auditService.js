const ActivityLog = require('../models/ActivityLog');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'token',
  'jwt',
  'secret',
  'apikey',
  'ingestkey',
  'ingestkeyhash',
  'authorization',
  'cookie',
  'x-service-key',
  'x-csrf-token'
]);

function sanitizeMetadata(input, depth = 0) {
  if (input === null || input === undefined) return input;
  if (depth > 4) return '[TRUNCATED]';
  if (Array.isArray(input)) {
    return input.slice(0, 50).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(input)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeMetadata(value, depth + 1);
      }
    }
    return out;
  }
  return input;
}

async function recordAudit({
  organizationId,
  actorId = null,
  actorType = 'USER',
  actorName = 'System',
  action,
  resourceType,
  resourceId,
  description,
  metadata = {}
}) {
  return ActivityLog.create({
    organizationId,
    actorId,
    actorType,
    actorName,
    action,
    resourceType,
    resourceId: String(resourceId),
    description,
    metadata: sanitizeMetadata(metadata)
  });
}

module.exports = {
  recordAudit,
  sanitizeMetadata
};

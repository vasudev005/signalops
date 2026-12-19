const { z } = require('zod');
const { ENVIRONMENTS, SEVERITY, ALERT_STATUS } = require('../utils/constants');

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const ingestAlertSchema = z.object({
  serviceId: z.string().regex(objectIdRegex, 'Valid serviceId is required'),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(250),
  description: z.string().trim().max(4000).optional().default(''),
  source: z.string().trim().min(2, 'Source is required').max(120),
  alertType: z.string().trim().max(120).optional(),
  environment: z.enum(Object.values(ENVIRONMENTS)),
  severity: z.enum(Object.values(SEVERITY)),
  sourceEventId: z.string().trim().min(1).max(200).optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true, message: 'occurredAt must be a valid ISO-8601 timestamp' })
    .optional(),
  metadata: z.record(z.unknown()).optional()
});

const manualAlertSchema = z.object({
  serviceId: z.string().regex(objectIdRegex, 'Valid serviceId is required'),
  title: z.string().trim().min(3).max(250),
  description: z.string().trim().max(4000).optional().default(''),
  source: z.string().trim().min(2).max(120).default('Manual Console'),
  alertType: z.string().trim().max(120).optional(),
  environment: z.enum(Object.values(ENVIRONMENTS)),
  severity: z.enum(Object.values(SEVERITY)),
  sourceEventId: z.string().trim().min(1).max(200).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional()
});

const listAlertsQuerySchema = z.object({
  serviceId: z.string().regex(objectIdRegex).optional(),
  environment: z.enum(Object.values(ENVIRONMENTS)).optional(),
  severity: z.enum(Object.values(SEVERITY)).optional(),
  status: z.enum(Object.values(ALERT_STATUS)).optional(),
  search: z.string().trim().max(120).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sort: z.string().optional()
});

module.exports = {
  ingestAlertSchema,
  manualAlertSchema,
  listAlertsQuerySchema
};

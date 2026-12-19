const { z } = require('zod');
const {
  ENVIRONMENTS,
  SEVERITY,
  INCIDENT_PRIORITY,
  INCIDENT_STATUS
} = require('../utils/constants');

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const assignIncidentSchema = z.object({
  assigneeId: z.string().regex(objectIdRegex, 'Valid assigneeId is required')
});

const acknowledgeIncidentSchema = z.object({
  note: z.string().trim().max(1000).optional().default('')
});

const updateIncidentStatusSchema = z.object({
  status: z.enum([INCIDENT_STATUS.IN_PROGRESS]),
  note: z.string().trim().max(1000).optional().default('')
});

const resolveIncidentSchema = z.object({
  resolutionNotes: z
    .string()
    .trim()
    .min(5, 'Resolution notes must be at least 5 characters long')
    .max(4000)
});

const listIncidentsQuerySchema = z.object({
  serviceId: z.string().regex(objectIdRegex).optional(),
  assignedTo: z.string().regex(objectIdRegex).optional(),
  environment: z.enum(Object.values(ENVIRONMENTS)).optional(),
  severity: z.enum(Object.values(SEVERITY)).optional(),
  priority: z.enum(Object.values(INCIDENT_PRIORITY)).optional(),
  status: z.enum(Object.values(INCIDENT_STATUS)).optional(),
  search: z.string().trim().max(120).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sort: z.string().optional()
});

module.exports = {
  assignIncidentSchema,
  acknowledgeIncidentSchema,
  updateIncidentStatusSchema,
  resolveIncidentSchema,
  listIncidentsQuerySchema
};

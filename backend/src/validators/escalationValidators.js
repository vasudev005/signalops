const { z } = require('zod');
const { ENVIRONMENTS, INCIDENT_PRIORITY, ROLES } = require('../utils/constants');

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const escalationLevelSchema = z.object({
  level: z.number().int().min(1).max(5),
  delayMinutes: z.number().int().min(0).max(1440).default(0),
  targetUserIds: z.array(z.string().regex(objectIdRegex)).optional().default([]),
  targetRole: z.enum(Object.values(ROLES)).nullable().optional().default(null)
});

const createPolicySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().default(''),
  serviceId: z.string().regex(objectIdRegex).nullable().optional().default(null),
  environment: z.enum(Object.values(ENVIRONMENTS)).nullable().optional().default(null),
  priorities: z
    .array(z.enum(Object.values(INCIDENT_PRIORITY)))
    .min(1)
    .default([INCIDENT_PRIORITY.P1, INCIDENT_PRIORITY.P2]),
  ackTimeoutMinutes: z.number().int().min(1).max(1440).default(15),
  levels: z.array(escalationLevelSchema).min(1),
  isActive: z.boolean().optional().default(true)
});

const updatePolicySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    serviceId: z.string().regex(objectIdRegex).nullable().optional(),
    environment: z.enum(Object.values(ENVIRONMENTS)).nullable().optional(),
    priorities: z.array(z.enum(Object.values(INCIDENT_PRIORITY))).min(1).optional(),
    ackTimeoutMinutes: z.number().int().min(1).max(1440).optional(),
    levels: z.array(escalationLevelSchema).min(1).optional(),
    isActive: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one policy field must be provided'
  });

module.exports = {
  createPolicySchema,
  updatePolicySchema
};

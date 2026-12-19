const { z } = require('zod');
const { ENVIRONMENTS, CRITICALITY, SERVICE_STATUS } = require('../utils/constants');

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const createServiceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().default(''),
  environment: z.enum(Object.values(ENVIRONMENTS)).default(ENVIRONMENTS.PRODUCTION),
  criticality: z.enum(Object.values(CRITICALITY)).default(CRITICALITY.MEDIUM),
  ownerId: z.string().regex(objectIdRegex, 'Invalid ownerId').nullable().optional()
});

const updateServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    environment: z.enum(Object.values(ENVIRONMENTS)).optional(),
    criticality: z.enum(Object.values(CRITICALITY)).optional(),
    ownerId: z.string().regex(objectIdRegex, 'Invalid ownerId').nullable().optional(),
    status: z.enum(Object.values(SERVICE_STATUS)).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one service field must be provided'
  });

const listServicesQuerySchema = z.object({
  environment: z.enum(Object.values(ENVIRONMENTS)).optional(),
  criticality: z.enum(Object.values(CRITICALITY)).optional(),
  status: z.enum(Object.values(SERVICE_STATUS)).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sort: z.string().optional()
});

module.exports = {
  createServiceSchema,
  updateServiceSchema,
  listServicesQuerySchema
};

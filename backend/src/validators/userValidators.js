const { z } = require('zod');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { passwordSchema } = require('./authValidators');

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160).toLowerCase(),
  password: passwordSchema,
  role: z.enum([ROLES.ADMIN, ROLES.MANAGER, ROLES.ENGINEER]).default(ROLES.ENGINEER),
  jobTitle: z.string().trim().max(100).optional().default(''),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([])
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: z.enum([ROLES.ADMIN, ROLES.MANAGER, ROLES.ENGINEER]).optional(),
    status: z.enum([USER_STATUS.ACTIVE, USER_STATUS.INACTIVE]).optional(),
    jobTitle: z.string().trim().max(100).optional(),
    skills: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    password: passwordSchema.optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update'
  });

const listUsersQuerySchema = z.object({
  role: z.enum([ROLES.ADMIN, ROLES.MANAGER, ROLES.ENGINEER]).optional(),
  status: z.enum([USER_STATUS.ACTIVE, USER_STATUS.INACTIVE]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sort: z.string().optional()
});

module.exports = {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema
};

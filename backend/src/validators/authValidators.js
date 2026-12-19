const { z } = require('zod');

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

const bootstrapSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  organizationSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(60)
    .optional(),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email().max(160).toLowerCase(),
  adminPassword: passwordSchema,
  bootstrapToken: z.string().min(1).optional()
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema
});

module.exports = {
  passwordSchema,
  bootstrapSchema,
  loginSchema,
  changePasswordSchema
};

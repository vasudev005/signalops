const { z } = require('zod');

const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    settings: z
      .object({
        deduplicationWindowMinutes: z.number().int().min(1).max(1440).optional(),
        correlationWindowMinutes: z.number().int().min(1).max(10080).optional(),
        defaultAckTimeoutMinutes: z.number().int().min(1).max(1440).optional()
      })
      .optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one organization field must be provided'
  });

module.exports = {
  updateOrganizationSchema
};

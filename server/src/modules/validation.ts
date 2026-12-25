import { z } from 'zod';
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier');
export const idParams = z.object({ projectId: objectIdSchema });
export const endpointParams = z.object({ endpointId: objectIdSchema });
export const eventParams = z.object({ eventId: objectIdSchema });
export const attemptParams = z.object({ attemptId: objectIdSchema });
export const projectCreate = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(1000).optional(),
  })
  .strict();
export const projectPatch = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0);
export const endpointCreate = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    destinationUrl: z.string().url().max(2048).optional(),
  })
  .strict();
export const endpointPatch = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    destinationUrl: z.union([z.string().url().max(2048), z.literal('')]).optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0);
export const eventQuery = z
  .object({
    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1)
      .transform((v) => v),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .transform((v) => v),
    endpointId: objectIdSchema.optional(),
    projectId: objectIdSchema.optional(),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']).optional(),
    status: z.enum(['not_configured', 'pending', 'success', 'failed']).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    search: z.string().trim().max(100).optional(),
    sort: z.enum(['newest', 'oldest']).default('newest'),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to' });
export function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  return schema.parse(value);
}
export type EventQuery = z.output<typeof eventQuery>;

import { z } from 'zod';
import { problemDetailsSchema } from './problem-details';
import { maxResourceFileSize, resourceFileTypeSchema } from './resources';

export const resourceIdParamsSchema = z.object({ id: z.uuid() });

export const resourceCheckResponseSchema = z.object({
  id: z.uuid(),
  status: z.literal('ready'),
  fileType: resourceFileTypeSchema,
  fileSize: z.number().int().min(1).max(maxResourceFileSize),
});

export const resourceFileRejectedProblemSchema = problemDetailsSchema.extend({
  status: z.literal(422),
  code: z.literal('RESOURCE_FILE_REJECTED'),
  reason: z.enum(['signature', 'mime', 'size', 'empty']),
});

export type ResourceFileType = z.infer<typeof resourceFileTypeSchema>;
export type ResourceCheckResponse = z.infer<typeof resourceCheckResponseSchema>;
export type ResourceFileRejection = z.infer<
  typeof resourceFileRejectedProblemSchema
>['reason'];

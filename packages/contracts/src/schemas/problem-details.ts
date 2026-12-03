import { z } from 'zod';

export const problemDetailsSchema = z.object({
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  requestId: z.uuid(),
});

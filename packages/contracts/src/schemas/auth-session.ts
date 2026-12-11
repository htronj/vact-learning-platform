import { z } from 'zod';

export const authSessionResponseSchema = z.object({
  userId: z.uuid(),
});

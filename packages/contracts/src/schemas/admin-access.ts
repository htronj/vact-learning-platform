import { z } from 'zod';

export const adminAccessResponseSchema = z.object({ allowed: z.literal(true) });

import { z } from 'zod';

export const previewExamplesResponseSchema = z.object({
  items: z.array(
    z.object({ id: z.number().int().positive(), title: z.string() }),
  ),
});

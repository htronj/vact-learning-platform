import { z } from 'zod';

export const subjectSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  sortOrder: z.number().int().positive(),
});

export const subjectsResponseSchema = z.object({
  items: z.array(subjectSchema),
});

export type Subject = z.infer<typeof subjectSchema>;
export type SubjectsResponse = z.infer<typeof subjectsResponseSchema>;

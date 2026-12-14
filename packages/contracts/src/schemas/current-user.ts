import { z } from 'zod';

export const roleNameSchema = z.enum(['Student', 'Teacher', 'Admin']);

export const currentUserResponseSchema = z.object({
  userId: z.uuid(),
  fullName: z.string().nullable(),
  roles: z.array(roleNameSchema),
});

export type RoleName = z.infer<typeof roleNameSchema>;
export type CurrentUserResponse = z.infer<typeof currentUserResponseSchema>;

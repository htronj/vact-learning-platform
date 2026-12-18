import { z } from 'zod';

/** File types the library accepts, matching the storage buckets. */
export const resourceFileTypeSchema = z.enum([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

/** 50 MB, the per-file limit of the buckets and core.resources. */
export const maxResourceFileSize = 52_428_800;

export const resourceUploadRequestSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).optional(),
    resourceType: z.enum(['document', 'image']),
    fileType: resourceFileTypeSchema,
    fileSize: z.number().int().min(1).max(maxResourceFileSize),
  })
  .refine(
    (value) =>
      (value.resourceType === 'document') ===
      (value.fileType === 'application/pdf'),
    { message: 'Documents are PDF files; images are PNG, JPEG or WebP' },
  );

export const resourceUploadResponseSchema = z.object({
  resourceId: z.uuid(),
  bucket: z.literal('temporary-uploads'),
  objectKey: z.string(),
  /** Absolute Storage URL; PUT the file there with its Content-Type. */
  uploadUrl: z.url(),
  expiresInSeconds: z.number().int().positive(),
});

export type ResourceUploadRequest = z.infer<typeof resourceUploadRequestSchema>;
export type ResourceUploadResponse = z.infer<
  typeof resourceUploadResponseSchema
>;

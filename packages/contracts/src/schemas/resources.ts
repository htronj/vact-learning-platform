import { z } from 'zod';

const imageFileTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** File types the library accepts, matching the storage buckets. */
export const resourceFileTypeSchema = z.enum([
  'application/pdf',
  ...imageFileTypes,
]);

/** 50 MB, the per-file limit of the buckets and core.resources. */
export const maxResourceFileSize = 52_428_800;

const resourceUploadFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  fileSize: z.number().int().min(1).max(maxResourceFileSize),
};

export const resourceUploadRequestSchema = z.discriminatedUnion(
  'resourceType',
  [
    z.strictObject({
      ...resourceUploadFields,
      resourceType: z.literal('document'),
      fileType: z.literal('application/pdf'),
    }),
    z.strictObject({
      ...resourceUploadFields,
      resourceType: z.literal('image'),
      fileType: z.enum(imageFileTypes),
    }),
  ],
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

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

const resourceTypeSchema = z.enum(['document', 'image', 'video', 'link']);

export const resourceSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(200)
    .refine((value) => !value.includes('\u0000'))
    .optional(),
  subjectId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  type: resourceTypeSchema.optional(),
  sort: z.enum(['newest', 'title', 'relevance']).optional(),
  savedOnly: z.preprocess(
    (value) => (value === 'true' ? true : value === 'false' ? false : value),
    z.boolean().default(false),
  ),
  page: z.coerce.number().int().positive().max(2_147_483_647).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const resourceSummarySchema = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  resourceType: resourceTypeSchema,
  fileType: z.string().nullable(),
  fileSize: z.number().int().positive().max(maxResourceFileSize).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  bookmarked: z.boolean(),
});

export const resourceSearchResponseSchema = z.object({
  items: z.array(resourceSummarySchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(50),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type ResourceSearchQuery = z.infer<typeof resourceSearchQuerySchema>;
export type ResourceSearchResponse = z.infer<
  typeof resourceSearchResponseSchema
>;
export type ResourceSummary = z.infer<typeof resourceSummarySchema>;

export const resourceAccessQuerySchema = z.object({
  purpose: z.enum(['download', 'preview']).default('download'),
});

export type ResourceAccessPurpose = z.infer<
  typeof resourceAccessQuerySchema
>['purpose'];

export const resourceAccessResponseSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('link'), url: z.url({ protocol: /^https$/ }) }),
  z.object({
    kind: z.literal('file'),
    url: z.url(),
    expiresInSeconds: z.literal(300),
    fileType: resourceFileTypeSchema,
  }),
]);

export type ResourceAccessResponse = z.infer<
  typeof resourceAccessResponseSchema
>;

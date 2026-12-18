import { createClient } from '@supabase/supabase-js';
import type { ResourceUploadRequest } from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export const uploadBucket = 'temporary-uploads' as const;
/** Storage signs upload URLs for two hours; it is not configurable per URL. */
export const uploadUrlLifetimeSeconds = 7200;

const startedSchema = z
  .array(
    z.object({
      resource_id: z.uuid(),
      object_key: z.string().regex(/^[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/),
    }),
  )
  .length(1);

export type UploadFailure = 'invalid' | 'forbidden' | 'limit' | 'unavailable';
export type UploadResult =
  | {
      kind: 'ok';
      data: { resourceId: string; objectKey: string; uploadUrl: string };
    }
  | { kind: UploadFailure };

/**
 * Starts a resource upload with the caller's token: the database records a
 * pending resource and generates its object key, then Storage signs an
 * upload URL for that key only (its policy checks the same resource).
 */
export function createResourceUploadStore(
  accessToken: string,
  env?: SupabaseBindings,
) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  const client = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  );

  return {
    async start(input: ResourceUploadRequest): Promise<UploadResult> {
      const { data, error } = await client
        .schema('api')
        .rpc('start_resource_upload', {
          p_title: input.title,
          p_description: input.description ?? '',
          p_resource_type: input.resourceType,
          p_file_type: input.fileType,
          p_file_size: input.fileSize,
        });
      if (error) {
        if (error.code === '54000') return { kind: 'limit' };
        if (error.code === '22023' || error.code === '23514') {
          return { kind: 'invalid' };
        }
        return error.code === '42501'
          ? { kind: 'forbidden' }
          : { kind: 'unavailable' };
      }
      const started = startedSchema.safeParse(data);
      if (!started.success) return { kind: 'unavailable' };
      const { resource_id: resourceId, object_key: objectKey } =
        started.data[0]!;

      // An unsigned pending resource is left for the abandoned-upload
      // cleanup (§55); it holds no file and nobody else can sign for it.
      const signed = await client.storage
        .from(uploadBucket)
        .createSignedUploadUrl(objectKey);
      if (signed.error || !signed.data) return { kind: 'unavailable' };
      return {
        kind: 'ok',
        data: { resourceId, objectKey, uploadUrl: signed.data.signedUrl },
      };
    },
  };
}

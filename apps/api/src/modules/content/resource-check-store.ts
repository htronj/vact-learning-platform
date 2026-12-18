import { createClient } from '@supabase/supabase-js';
import {
  maxResourceFileSize,
  resourceFileTypeSchema,
  type ResourceCheckResponse,
  type ResourceFileRejection,
  type ResourceFileType,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import { sniffFileType } from './file-signature';
import { uploadBucket } from './resource-upload-store';

const pendingUploadSchema = z.object({
  object_key: z.string().regex(/^[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/),
  file_type: resourceFileTypeSchema,
});
const storageErrorSchema = z.object({
  statusCode: z.union([z.number(), z.string()]),
});

type CheckedFile =
  | { ok: true; file: Blob; type: ResourceFileType }
  | { ok: false; reason: ResourceFileRejection };

type CheckResult =
  | { kind: 'ready'; resource: ResourceCheckResponse }
  | { kind: 'rejected'; reason: ResourceFileRejection }
  | { kind: 'missing-file' | 'not-found' | 'unavailable' };

async function checkFile(
  response: Response,
  expectedType: ResourceFileType,
): Promise<CheckedFile> {
  const chunks: BlobPart[] = [];
  const signature = new Uint8Array(12);
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      for (
        let chunk = await reader.read();
        !chunk.done;
        chunk = await reader.read()
      ) {
        const bytes = chunk.value;
        if (size + bytes.byteLength > maxResourceFileSize) {
          await reader.cancel();
          return { ok: false, reason: 'size' };
        }
        if (size < signature.length) {
          signature.set(bytes.subarray(0, signature.length - size), size);
        }
        chunks.push(bytes);
        size += bytes.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
  }

  if (size === 0) return { ok: false, reason: 'empty' };
  const type = sniffFileType(signature.subarray(0, size));
  if (type !== expectedType) return { ok: false, reason: 'signature' };

  const mime = response.headers
    .get('Content-Type')
    ?.split(';')[0]
    ?.trim()
    .toLowerCase();
  if (mime !== type) return { ok: false, reason: 'mime' };
  return { ok: true, file: new Blob(chunks, { type }), type };
}

export async function confirmResourceUpload(
  id: string,
  userId: string,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<CheckResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }

  try {
    const caller = createClient<Database>(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      { accessToken: async () => accessToken },
    );
    const pending = await caller
      .schema('api')
      .rpc('get_pending_resource_upload', { p_resource_id: id })
      .maybeSingle();
    if (pending.error) return { kind: 'unavailable' };
    if (!pending.data) return { kind: 'not-found' };
    const secretKey = env.SUPABASE_SECRET_KEY;
    if (!secretKey) return { kind: 'unavailable' };

    const parsed = pendingUploadSchema.safeParse(pending.data);
    if (!parsed.success) return { kind: 'unavailable' };
    const { object_key: key, file_type: expectedType } = parsed.data;

    const privilegedFetch: typeof fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('apikey', secretKey);
      // A legacy JWT service key is not exchanged by the gateway; send it as
      // the bearer too. Opaque sb_secret_ keys need only the apikey header.
      if (!secretKey.startsWith('sb_secret_')) {
        headers.set('Authorization', `Bearer ${secretKey}`);
      }
      // Workers support only follow/manual. Never follow a redirect with the
      // secret key; treat any redirect as a failure instead.
      return fetch(input, { ...init, headers, redirect: 'manual' }).then(
        (response) => {
          if (response.status >= 300 && response.status < 400) {
            throw new Error('Unexpected redirect from Supabase');
          }
          return response;
        },
      );
    };
    const admin = createClient<Database>(env.SUPABASE_URL, secretKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
      global: { fetch: privilegedFetch },
    });
    // Read the Storage headers and count the actual bytes with a hard cap.
    const url = new URL(
      `storage/v1/object/${uploadBucket}/${encodeURIComponent(key)}`,
      env.SUPABASE_URL.replace(/\/?$/, '/'),
    );
    const response = await privilegedFetch(url, {
      headers: { 'Cache-Control': 'no-store' },
    });
    if (!response.ok) {
      if (response.status === 404) return { kind: 'missing-file' };
      if (response.status === 400) {
        const error = storageErrorSchema.safeParse(await response.json());
        if (error.success && String(error.data.statusCode) === '404') {
          return { kind: 'missing-file' };
        }
      }
      return { kind: 'unavailable' };
    }

    const checked = await checkFile(response, expectedType);
    if (checked.ok) {
      // The signed upload URL can recreate a deleted source. Write the
      // bytes we checked, without re-reading the temporary key or upserting.
      const copy = await admin.storage
        .from('documents')
        .upload(key, checked.file, {
          contentType: checked.type,
          upsert: false,
        });
      if (copy.error) return { kind: 'unavailable' };
    }

    // Record the outcome before removing the source, so a failed step can be
    // retried instead of leaving the resource pending with no file to check.
    const finished = await admin.schema('api').rpc('finish_resource_upload', {
      p_resource_id: id,
      p_uploaded_by: userId,
      p_accepted: checked.ok,
      ...(checked.ok && {
        p_file_type: checked.type,
        p_file_size: checked.file.size,
      }),
    });
    if (finished.error) {
      if (checked.ok) {
        // Undo only the copy this request made; the key stays free for a retry.
        await admin.storage.from('documents').remove([key]);
      }
      return {
        kind: finished.error.code === 'P0002' ? 'not-found' : 'unavailable',
      };
    }

    // The resource is no longer pending. A failed removal leaves the source
    // for the cleanup job, which removes objects of non-pending resources.
    await admin.storage.from(uploadBucket).remove([key]);

    if (!checked.ok) return { kind: 'rejected', reason: checked.reason };
    return {
      kind: 'ready',
      resource: {
        id,
        status: 'ready',
        fileType: checked.type,
        fileSize: checked.file.size,
      },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

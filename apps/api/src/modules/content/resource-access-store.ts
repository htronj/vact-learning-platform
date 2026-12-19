import { createClient } from '@supabase/supabase-js';
import {
  type ResourceAccessPurpose,
  resourceAccessResponseSchema,
  resourceFileTypeSchema,
  type ResourceAccessResponse,
  type ResourceFileType,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import { createResourceAdminClient } from './resource-admin-client';

const lifetimeSeconds = 300;
const extensions: Record<ResourceFileType, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

type ResourceAccessResult =
  | { kind: 'ok'; access: ResourceAccessResponse }
  | { kind: 'not-found' | 'unavailable' | 'invalid-purpose' };

function downloadName(title: string, fileType: ResourceFileType): string {
  const stem = title
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replaceAll('Đ', 'D')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .slice(0, 100)
    .replace(/^[-_]+|[-_]+$/g, '');
  return `${stem || 'resource'}.${extensions[fileType]}`;
}

export async function getResourceAccess(
  id: string,
  accessToken: string,
  purpose: ResourceAccessPurpose,
  env?: SupabaseBindings,
): Promise<ResourceAccessResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }

  try {
    const caller = createClient<Database>(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      { accessToken: async () => accessToken },
    );
    const { data: resource, error } = await caller
      .schema('api')
      .rpc('get_resource_access', { p_resource_id: id })
      .maybeSingle();
    if (error) return { kind: 'unavailable' };
    if (!resource) return { kind: 'not-found' };

    if (
      purpose === 'preview' &&
      (!resource.storage_path ||
        resource.external_url !== null ||
        resource.file_type !== 'application/pdf')
    ) {
      return { kind: 'invalid-purpose' };
    }

    if (resource.external_url !== null) {
      const link = resourceAccessResponseSchema.safeParse({
        kind: 'link',
        url: resource.external_url,
      });
      return link.success
        ? { kind: 'ok', access: link.data }
        : { kind: 'unavailable' };
    }

    const secretKey = env.SUPABASE_SECRET_KEY;
    const fileType = resourceFileTypeSchema.safeParse(resource.file_type);
    if (!secretKey || !resource.storage_path || !fileType.success) {
      return { kind: 'unavailable' };
    }
    const { admin } = createResourceAdminClient(env.SUPABASE_URL, secretKey);
    const filename =
      purpose === 'download'
        ? downloadName(resource.title, fileType.data)
        : null;
    const file = await admin.storage
      .from('documents')
      .createSignedUrl(
        resource.storage_path,
        lifetimeSeconds,
        filename ? { download: filename } : undefined,
      );
    if (file.error || !file.data) return { kind: 'unavailable' };

    const url = new URL(file.data.signedUrl);
    if (
      url.origin !== new URL(env.SUPABASE_URL).origin ||
      // Only a URL for this object in the documents bucket is handed out.
      url.pathname !==
        `/storage/v1/object/sign/documents/${resource.storage_path}` ||
      !url.searchParams.get('token') ||
      url.searchParams.get('download') !== filename
    ) {
      return { kind: 'unavailable' };
    }
    return {
      kind: 'ok',
      access: {
        kind: 'file',
        url: url.href,
        expiresInSeconds: lifetimeSeconds,
        fileType: fileType.data,
      },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function setResourceBookmark(
  id: string,
  saved: boolean,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<'ok' | 'not-found' | 'unavailable'> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return 'unavailable';
  }

  try {
    const { error } = await createClient<Database>(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      { accessToken: async () => accessToken },
    )
      .schema('api')
      .rpc('set_resource_bookmark', { p_resource_id: id, p_saved: saved });
    if (!error) return 'ok';
    return error.code === 'P0002' ? 'not-found' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

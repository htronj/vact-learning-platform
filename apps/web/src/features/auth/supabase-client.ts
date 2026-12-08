import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

function parseEndpoint(value: string | undefined) {
  try {
    return value ? new URL(value) : null;
  } catch {
    return null;
  }
}

const endpoint = parseEndpoint(supabaseUrl);
const isLocalEndpoint =
  import.meta.env.DEV &&
  endpoint?.protocol === 'http:' &&
  ['localhost', '127.0.0.1'].includes(endpoint.hostname);

export const supabaseClient =
  endpoint &&
  (endpoint.protocol === 'https:' || isLocalEndpoint) &&
  !endpoint.username &&
  !endpoint.password &&
  publishableKey &&
  /^sb_publishable_[\w-]+$/.test(publishableKey)
    ? createClient(endpoint.origin, publishableKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null;

export async function isGoogleSignInEnabled() {
  if (!supabaseClient || !endpoint || !publishableKey) return false;

  const response = await fetch(new URL('/auth/v1/settings', endpoint), {
    headers: { apikey: publishableKey },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return false;

  const settings: { external?: { google?: unknown } } = await response.json();
  return settings?.external?.google === true;
}

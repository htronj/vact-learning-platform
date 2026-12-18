import { createClient } from '@supabase/supabase-js';
import type { Database } from '@vact/shared';

export function createResourceAdminClient(url: string, secretKey: string) {
  const privilegedFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set('apikey', secretKey);
    // A legacy JWT service key is not exchanged by the gateway.
    if (!secretKey.startsWith('sb_secret_')) {
      headers.set('Authorization', `Bearer ${secretKey}`);
    }
    // Workers support only follow/manual. Never forward the secret on redirect.
    const response = await fetch(input, {
      ...init,
      headers,
      redirect: 'manual',
    });
    if (response.status >= 300 && response.status < 400) {
      throw new Error('Unexpected redirect from Supabase');
    }
    return response;
  };
  const admin = createClient<Database>(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: { fetch: privilegedFetch },
  });
  return { admin, privilegedFetch };
}

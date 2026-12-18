/** The signed-in user's access token, or undefined without a session. */
export async function readAccessToken(): Promise<string | undefined> {
  const { supabaseClient } = await import('./supabase-client');
  const { data } = (await supabaseClient?.auth.getSession()) ?? {};
  return data?.session?.access_token;
}

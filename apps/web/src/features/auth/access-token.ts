/** The signed-in user's access token, or undefined without a session. */
export async function readAccessToken(
  expectedUserId?: string,
): Promise<string | undefined> {
  const { supabaseClient } = await import('./supabase-client');
  const { data } = (await supabaseClient?.auth.getSession()) ?? {};
  const session = data?.session;
  if (expectedUserId !== undefined && session?.user.id !== expectedUserId) {
    return undefined;
  }
  return session?.access_token;
}

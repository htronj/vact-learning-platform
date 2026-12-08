import { useEffect, useState } from 'react';

export type AccountIdentity = { name?: string; email?: string };

function nonempty(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

export function useAccountIdentity() {
  const [account, setAccount] = useState<AccountIdentity | null>();

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void import('./supabase-client')
      .then(({ supabaseClient }) => {
        if (!active) return;
        if (!supabaseClient) {
          setAccount(null);
          return;
        }

        const {
          data: { subscription },
        } = supabaseClient.auth.onAuthStateChange((_event, session) => {
          if (!active) return;
          const user = session?.user;
          setAccount(
            user
              ? {
                  name:
                    nonempty(user.user_metadata.full_name) ??
                    nonempty(user.user_metadata.name),
                  email: nonempty(user.email),
                }
              : null,
          );
        });
        unsubscribe = () => subscription.unsubscribe();
      })
      .catch(() => {
        if (active) setAccount(null);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  return account;
}

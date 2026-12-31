import { useQuery, useQueryClient } from '@tanstack/react-query';
import { currentUserResponseSchema, type RoleName } from '@vact/contracts';
import { useEffect, useRef, useState } from 'react';

export type AccountIdentity = {
  userId?: string;
  name?: string;
  email?: string;
  roles?: RoleName[];
  profileStatus: 'pending' | 'error' | 'success';
  retryProfile: () => void;
};

type SessionIdentity = { userId: string; name?: string; email?: string };

export const roleLabels: Record<RoleName, string> = {
  Student: 'Học sinh',
  Teacher: 'Giáo viên',
  Admin: 'Quản trị viên',
};

const currentUserKey = 'current-user';

function nonempty(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

async function fetchCurrentUser(accessToken: string, signal: AbortSignal) {
  const response = await fetch('/api/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  if (!response.ok) throw new Error('Unable to load the current user');
  return currentUserResponseSchema.parse(await response.json());
}

export function useAccountIdentity(): AccountIdentity | null | undefined {
  const queryClient = useQueryClient();
  const accessToken = useRef('');
  const [session, setSession] = useState<SessionIdentity | null>();

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let progressOwner: string | undefined;

    void import('./supabase-client')
      .then(({ supabaseClient }) => {
        if (!active) return;
        if (!supabaseClient) {
          setSession(null);
          return;
        }

        const {
          data: { subscription },
        } = supabaseClient.auth.onAuthStateChange((_event, authSession) => {
          if (!active) return;
          const user = authSession?.user;
          if (progressOwner && progressOwner !== user?.id) {
            queryClient.removeQueries({
              queryKey: ['topic-progress', progressOwner],
            });
            queryClient.removeQueries({
              queryKey: ['knowledge-map', progressOwner],
            });
            queryClient.removeQueries({
              queryKey: ['curriculum-subjects', progressOwner],
            });
            queryClient.removeQueries({
              queryKey: ['student-dashboard', progressOwner],
            });
            queryClient.removeQueries({
              queryKey: ['student-analytics-charts', progressOwner],
            });
            queryClient.removeQueries({ queryKey: ['attempt'] });
          }
          progressOwner = user?.id;
          accessToken.current = authSession?.access_token ?? '';
          if (!user) {
            queryClient.removeQueries({ queryKey: [currentUserKey] });
            // Signed-in content must not outlive the session.
            queryClient.removeQueries({ queryKey: ['topic'] });
            for (const key of [
              'attempt',
              'authoring-lessons',
              'subjects',
              'subject-topics',
              'curriculum-subjects',
              'knowledge-map',
              'topic-lessons',
              'published-lesson',
              'library-resources',
              'student-dashboard',
              'student-analytics-charts',
            ]) {
              queryClient.removeQueries({ queryKey: [key] });
            }
            setSession(null);
            return;
          }
          setSession({
            userId: user.id,
            name:
              nonempty(user.user_metadata.full_name) ??
              nonempty(user.user_metadata.name),
            email: nonempty(user.email),
          });
        });
        unsubscribe = () => subscription.unsubscribe();
      })
      .catch(() => {
        if (active) setSession(null);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [queryClient]);

  // Token refreshes keep the same key, so the profile is not refetched each hour.
  const profile = useQuery({
    queryKey: [currentUserKey, session?.userId],
    queryFn: ({ signal }) => fetchCurrentUser(accessToken.current, signal),
    enabled: Boolean(session),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
  });

  if (!session) return session;
  return {
    userId: session.userId,
    name: nonempty(profile.data?.fullName) ?? session.name,
    email: session.email,
    roles: profile.data?.roles,
    profileStatus: profile.status,
    retryProfile: () => void profile.refetch(),
  };
}

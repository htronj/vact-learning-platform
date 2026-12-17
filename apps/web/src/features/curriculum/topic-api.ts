import { queryOptions } from '@tanstack/react-query';
import {
  topicDetailResponseSchema,
  type TopicDetailResponse,
} from '@vact/contracts';

export type TopicFailure = 'not-found' | 'unauthorized' | 'unavailable';

export class TopicRequestError extends Error {
  constructor(readonly kind: TopicFailure) {
    super(`Topic request failed: ${kind}`);
  }
}

export const topicQueryKey = (topicId: string) => ['topic', topicId] as const;

async function readAccessToken() {
  const { supabaseClient } = await import('../auth/supabase-client');
  const { data } = (await supabaseClient?.auth.getSession()) ?? {};
  return data?.session?.access_token;
}

/** Loads GET /api/v1/topics/{id}; failures carry a kind for the UI state. */
export async function fetchTopicDetail(
  topicId: string,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<TopicDetailResponse> {
  const token = await getToken();
  if (!token) throw new TopicRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch(`/api/v1/topics/${encodeURIComponent(topicId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new TopicRequestError('unavailable');
  }
  if (response.status === 400 || response.status === 404) {
    throw new TopicRequestError('not-found');
  }
  if (response.status === 401) throw new TopicRequestError('unauthorized');
  if (!response.ok) throw new TopicRequestError('unavailable');

  const parsed = topicDetailResponseSchema.safeParse(await response.json());
  if (!parsed.success) throw new TopicRequestError('unavailable');
  return parsed.data;
}

export const topicFailureKind = (error: unknown): TopicFailure =>
  error instanceof TopicRequestError ? error.kind : 'unavailable';

/** Query options shared by the topic page and its tests. */
export const topicQueryOptions = (
  topicId: string,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: topicQueryKey(topicId),
    queryFn: ({ signal }) => fetchTopicDetail(topicId, signal, getToken),
    // Only a temporary outage is worth one more try.
    retry: (count, error) =>
      topicFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

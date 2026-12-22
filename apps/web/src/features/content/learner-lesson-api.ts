import {
  mutationOptions,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';
import {
  lessonProgressResponseSchema,
  publishedLessonSchema,
  topicLessonsResponseSchema,
  topicProgressSchema,
  type SetLessonProgress,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';
import {
  lessonFailureKind,
  LessonRequestError,
  type TokenReader,
} from './lesson-api';

async function request<T>(
  path: string,
  schema: {
    safeParse: (
      value: unknown,
    ) => { success: true; data: T } | { success: false };
  },
  init: RequestInit,
  getToken: TokenReader = readAccessToken,
): Promise<T> {
  const token = await getToken();
  if (!token) throw new LessonRequestError('unauthorized');
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new LessonRequestError('unavailable');
  }
  if (response.status === 401) throw new LessonRequestError('unauthorized');
  // A malformed id and a hidden lesson both mean "not here" to a learner.
  if (response.status === 400 || response.status === 404) {
    throw new LessonRequestError('not-found');
  }
  if (!response.ok) throw new LessonRequestError('unavailable');
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new LessonRequestError('unavailable');
  return parsed.data;
}

const retryUnavailable = (count: number, error: unknown) =>
  lessonFailureKind(error) === 'unavailable' && count < 1;

/** Published lessons of a topic, first page (the API caps pages at 50). */
export const topicLessonsQueryOptions = (
  topicId: string,
  getToken?: TokenReader,
) =>
  queryOptions({
    queryKey: ['topic-lessons', topicId] as const,
    queryFn: ({ signal }) =>
      request(
        `/api/v1/topics/${encodeURIComponent(topicId)}/lessons?pageSize=50`,
        topicLessonsResponseSchema,
        { signal },
        getToken,
      ),
    retry: retryUnavailable,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

export const publishedLessonQueryOptions = (
  lessonId: string,
  getToken?: TokenReader,
) =>
  queryOptions({
    queryKey: ['published-lesson', lessonId] as const,
    queryFn: ({ signal }) =>
      request(
        `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
        publishedLessonSchema,
        { signal },
        getToken,
      ),
    retry: retryUnavailable,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

export const topicProgressQueryOptions = (
  topicId: string,
  userId: string | undefined,
  getToken: TokenReader = () =>
    userId ? readAccessToken(userId) : Promise.resolve(undefined),
) =>
  queryOptions({
    queryKey: ['topic-progress', userId, topicId] as const,
    queryFn: ({ signal }) =>
      request(
        `/api/v1/topics/${encodeURIComponent(topicId)}/progress`,
        topicProgressSchema,
        { signal },
        getToken,
      ),
    enabled: Boolean(userId),
    retry: retryUnavailable,
    staleTime: 0,
  });

export function saveLessonProgress(
  lessonId: string,
  { progressPercent, completed }: SetLessonProgress,
  getToken?: TokenReader,
) {
  return request(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/progress`,
    lessonProgressResponseSchema,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progressPercent, completed }),
    },
    getToken,
  );
}

export function lessonCompletionMutationOptions(
  queryClient: QueryClient,
  topicId: string,
  userId: string,
  lessonId: string,
) {
  const { queryKey } = topicProgressQueryOptions(topicId, userId);
  return mutationOptions({
    mutationFn: (completed: boolean) =>
      saveLessonProgress(
        lessonId,
        { completed, progressPercent: completed ? 100 : 0 },
        () => readAccessToken(userId),
      ),
    onSuccess: async ({ lessonId, status, progressPercent, completedAt }) => {
      // A read started before this write may still contain the old state.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, (previous) => {
        if (!previous) return previous;
        const lessons = previous.lessons.filter(
          (row) => row.lessonId !== lessonId,
        );
        lessons.push({ lessonId, status, progressPercent, completedAt });
        const completedCount = lessons.filter(
          (row) => row.status === 'completed',
        ).length;
        return {
          ...previous,
          lessons,
          completedCount,
          percent: previous.lessonCount
            ? Math.round((completedCount * 100) / previous.lessonCount)
            : 0,
        };
      });
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({
        queryKey: ['knowledge-map', userId],
      });
    },
  });
}

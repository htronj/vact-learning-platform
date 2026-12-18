import { queryOptions } from '@tanstack/react-query';
import {
  publishedLessonSchema,
  topicLessonsResponseSchema,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';
import {
  lessonFailureKind,
  LessonRequestError,
  type TokenReader,
} from './lesson-api';

async function get<T>(
  path: string,
  schema: {
    safeParse: (
      value: unknown,
    ) => { success: true; data: T } | { success: false };
  },
  signal?: AbortSignal,
  getToken: TokenReader = readAccessToken,
): Promise<T> {
  const token = await getToken();
  if (!token) throw new LessonRequestError('unauthorized');
  let response: Response;
  try {
    response = await fetch(path, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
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
      get(
        `/api/v1/topics/${encodeURIComponent(topicId)}/lessons?pageSize=50`,
        topicLessonsResponseSchema,
        signal,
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
      get(
        `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
        publishedLessonSchema,
        signal,
        getToken,
      ),
    retry: retryUnavailable,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

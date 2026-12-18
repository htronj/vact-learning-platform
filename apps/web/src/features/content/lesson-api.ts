import {
  authoringLessonsResponseSchema,
  lessonSchema,
  subjectsResponseSchema,
  subjectTopicsResponseSchema,
  type CreateLesson,
} from '@vact/contracts';
import { z } from 'zod';
import { readAccessToken } from '../auth/access-token';

export type LessonFailure =
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'invalid'
  | 'conflict'
  | 'unavailable';

export class LessonRequestError extends Error {
  constructor(
    readonly kind: LessonFailure,
    readonly code?: string,
  ) {
    super(`Lesson request failed: ${kind}`);
  }
}

export const lessonFailureKind = (error: unknown): LessonFailure =>
  error instanceof LessonRequestError ? error.kind : 'unavailable';

export type TokenReader = () => Promise<string | undefined>;

const statusKinds: Record<number, LessonFailure> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  409: 'conflict',
};

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    getToken?: TokenReader;
  } = {},
): Promise<T> {
  const token = await (options.getToken ?? readAccessToken)();
  if (!token) throw new LessonRequestError('unauthorized');
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new LessonRequestError('unavailable');
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    throw new LessonRequestError(
      statusKinds[response.status] ?? 'unavailable',
      typeof problem?.code === 'string' ? problem.code : undefined,
    );
  }
  const parsed = schema.safeParse(
    response.status === 204 ? null : await response.json().catch(() => null),
  );
  if (!parsed.success) throw new LessonRequestError('unavailable');
  return parsed.data;
}

export const lessonKeys = {
  all: ['authoring-lessons'] as const,
  list: (page: number) => ['authoring-lessons', 'list', page] as const,
  detail: (id: string) => ['authoring-lessons', 'detail', id] as const,
  topic: (topicId: string) => ['authoring-lessons', 'topic', topicId] as const,
};

export const fetchAuthoringLessons = (
  page: number,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/lessons?page=${page}&pageSize=50`,
    authoringLessonsResponseSchema,
    { signal, getToken },
  );

/** The first 50 lessons of one topic that the caller manages, in order. */
export const fetchTopicAuthoringLessons = (
  topicId: string,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/lessons?topicId=${encodeURIComponent(topicId)}&pageSize=50`,
    authoringLessonsResponseSchema,
    { signal, getToken },
  );

export const reorderLessons = (
  topicId: string,
  lessonIds: string[],
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/topics/${encodeURIComponent(topicId)}/lesson-order`,
    z.null(),
    { method: 'PUT', body: { lessonIds }, getToken },
  );

export const fetchAuthoringLesson = (
  id: string,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(`/api/v1/admin/lessons/${encodeURIComponent(id)}`, lessonSchema, {
    signal,
    getToken,
  });

export const saveLesson = (
  id: string | undefined,
  input: CreateLesson,
  getToken?: TokenReader,
) =>
  request(
    id
      ? `/api/v1/admin/lessons/${encodeURIComponent(id)}`
      : '/api/v1/admin/lessons',
    lessonSchema,
    { method: id ? 'PUT' : 'POST', body: input, getToken },
  );

export const setLessonStatus = (
  id: string,
  status: 'draft' | 'published',
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/lessons/${encodeURIComponent(id)}/${status === 'published' ? 'publish' : 'unpublish'}`,
    lessonSchema,
    { method: 'POST', getToken },
  );

export const fetchSubjects = (signal?: AbortSignal, getToken?: TokenReader) =>
  request('/api/v1/subjects', subjectsResponseSchema, { signal, getToken });

export const fetchSubjectTopics = (
  subjectId: string,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/topics`,
    subjectTopicsResponseSchema,
    { signal, getToken },
  );

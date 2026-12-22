import { queryOptions } from '@tanstack/react-query';
import {
  knowledgeMapResponseSchema,
  subjectsResponseSchema,
  type KnowledgeMapResponse,
  type SubjectsResponse,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';

export type KnowledgeMapFailure = 'not-found' | 'unauthorized' | 'unavailable';

export class KnowledgeMapRequestError extends Error {
  constructor(readonly kind: KnowledgeMapFailure) {
    super(`Knowledge map request failed: ${kind}`);
  }
}

export const knowledgeMapFailureKind = (
  error: unknown,
): KnowledgeMapFailure =>
  error instanceof KnowledgeMapRequestError ? error.kind : 'unavailable';

export const curriculumSubjectsQueryKey = (userId: string | undefined) =>
  ['curriculum-subjects', userId ?? 'anonymous'] as const;

export const knowledgeMapQueryKey = (
  subjectId: string,
  userId: string | undefined,
) => ['knowledge-map', userId ?? 'anonymous', subjectId] as const;

async function fetchJson<T>(
  path: string,
  parse: (data: unknown) => { success: true; data: T } | { success: false },
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<T> {
  const token = await getToken();
  if (!token) throw new KnowledgeMapRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch(path, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new KnowledgeMapRequestError('unavailable');
  }
  if (response.status === 400 || response.status === 404) {
    throw new KnowledgeMapRequestError('not-found');
  }
  if (response.status === 401) {
    throw new KnowledgeMapRequestError('unauthorized');
  }
  if (!response.ok) {
    throw new KnowledgeMapRequestError('unavailable');
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = parse(body);
  if (!parsed.success) throw new KnowledgeMapRequestError('unavailable');
  return parsed.data;
}

export function fetchCurriculumSubjects(
  signal: AbortSignal,
  getToken?: () => Promise<string | undefined>,
): Promise<SubjectsResponse> {
  return fetchJson(
    '/api/v1/subjects',
    (data) => subjectsResponseSchema.safeParse(data),
    signal,
    getToken,
  );
}

/** Loads GET /api/v1/subjects/{id}/knowledge-map with the caller bearer token. */
export function fetchKnowledgeMap(
  subjectId: string,
  signal: AbortSignal,
  getToken?: () => Promise<string | undefined>,
): Promise<KnowledgeMapResponse> {
  return fetchJson(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/knowledge-map`,
    (data) => knowledgeMapResponseSchema.safeParse(data),
    signal,
    getToken,
  );
}

export const curriculumSubjectsQueryOptions = (
  userId: string | undefined,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: curriculumSubjectsQueryKey(userId),
    queryFn: ({ signal }) => fetchCurriculumSubjects(signal, getToken),
    retry: (count, error) =>
      knowledgeMapFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

export const knowledgeMapQueryOptions = (
  subjectId: string,
  userId: string | undefined,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: knowledgeMapQueryKey(subjectId, userId),
    queryFn: ({ signal }) => fetchKnowledgeMap(subjectId, signal, getToken),
    retry: (count, error) =>
      knowledgeMapFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

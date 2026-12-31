import { queryOptions } from '@tanstack/react-query';
import {
  listMistakesResponseSchema,
  mistakeDetailResponseSchema,
  setMistakeReasonResponseSchema,
  startMistakeReviewResponseSchema,
  subjectsResponseSchema,
  subjectTopicsResponseSchema,
  type ListMistakesQuery,
  type ListMistakesResponse,
  type MistakeDetailResponse,
  type SetMistakeReasonResponse,
  type StartMistakeReviewResponse,
  type SubjectsResponse,
  type SubjectTopicsResponse,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';

export type MistakesFailure =
  | 'unauthorized'
  | 'forbidden'
  | 'invalid'
  | 'not_found'
  | 'conflict'
  | 'unavailable';

export class MistakesRequestError extends Error {
  constructor(readonly kind: MistakesFailure) {
    super(`Mistakes request failed: ${kind}`);
    this.name = 'MistakesRequestError';
  }
}

export const mistakesFailureKind = (error: unknown): MistakesFailure =>
  error instanceof MistakesRequestError ? error.kind : 'unavailable';

export const mistakesListQueryKey = (
  userId: string | undefined,
  filters: ListMistakesQuery,
) => ['mistakes-list', userId ?? 'anonymous', filters] as const;

export const mistakeDetailQueryKey = (
  userId: string | undefined,
  questionId: string,
) => ['mistake-detail', userId ?? 'anonymous', questionId] as const;

export const mistakeSubjectsQueryKey = (userId: string | undefined) =>
  ['mistake-subjects', userId ?? 'anonymous'] as const;

export const mistakeSubjectTopicsQueryKey = (
  userId: string | undefined,
  subjectId: string,
) => ['mistake-subject-topics', userId ?? 'anonymous', subjectId] as const;

function mapStatusToFailure(status: number): MistakesFailure {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400) return 'invalid';
  return 'unavailable';
}

async function fetchJson<T>(
  url: string,
  parse: (data: unknown) => { success: true; data: T } | { success: false },
  init: RequestInit,
  getToken: () => Promise<string | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  const token = await getToken();
  if (!token) throw new MistakesRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new MistakesRequestError('unavailable');
  }

  if (!response.ok) {
    throw new MistakesRequestError(mapStatusToFailure(response.status));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new MistakesRequestError('unavailable');
  }

  const parsed = parse(body);
  if (!parsed.success) throw new MistakesRequestError('unavailable');
  return parsed.data;
}

export function buildMistakesListUrl(filters: ListMistakesQuery): string {
  const params = new URLSearchParams();
  if (filters.subjectId) params.set('subjectId', filters.subjectId);
  if (filters.topicId) params.set('topicId', filters.topicId);
  params.set('status', filters.status);
  params.set('minWrongCount', String(filters.minWrongCount));
  params.set('sort', filters.sort);
  params.set('limit', String(filters.limit));
  params.set('offset', String(filters.offset));
  return `/api/v1/mistakes?${params.toString()}`;
}

export function fetchMyMistakes(
  filters: ListMistakesQuery,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<ListMistakesResponse> {
  return fetchJson(
    buildMistakesListUrl(filters),
    (data) => listMistakesResponseSchema.safeParse(data),
    { method: 'GET' },
    getToken,
    signal,
  );
}

export function fetchMyMistakeDetail(
  questionId: string,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<MistakeDetailResponse> {
  return fetchJson(
    `/api/v1/mistakes/${encodeURIComponent(questionId)}`,
    (data) => mistakeDetailResponseSchema.safeParse(data),
    { method: 'GET' },
    getToken,
    signal,
  );
}

export function saveMyMistakeReason(
  questionId: string,
  reason: string | null,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<SetMistakeReasonResponse> {
  return fetchJson(
    `/api/v1/mistakes/${encodeURIComponent(questionId)}/reason`,
    (data) => setMistakeReasonResponseSchema.safeParse(data),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
    getToken,
  );
}

export function startMistakeReview(
  questionIds: readonly string[],
  idempotencyKey: string,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<StartMistakeReviewResponse> {
  return fetchJson(
    '/api/v1/mistakes/review-attempts',
    (data) => startMistakeReviewResponseSchema.safeParse(data),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ questionIds }),
    },
    getToken,
  );
}

export function fetchSubjectsForMistakes(
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<SubjectsResponse> {
  return fetchJson(
    '/api/v1/subjects',
    (data) => subjectsResponseSchema.safeParse(data),
    { method: 'GET' },
    getToken,
    signal,
  );
}

export function fetchTopicsForMistakeSubject(
  subjectId: string,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<SubjectTopicsResponse> {
  return fetchJson(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/topics`,
    (data) => subjectTopicsResponseSchema.safeParse(data),
    { method: 'GET' },
    getToken,
    signal,
  );
}

const tokenReaderFor = (
  userId?: string,
  getToken?: () => Promise<string | undefined>,
) =>
  getToken ??
  (userId ? () => readAccessToken(userId) : () => Promise.resolve(undefined));

export const mistakesListQueryOptions = (
  userId: string | undefined,
  filters: ListMistakesQuery,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: mistakesListQueryKey(userId, filters),
    queryFn: ({ signal }) =>
      fetchMyMistakes(filters, signal, tokenReaderFor(userId, getToken)),
    retry: (count, error) =>
      mistakesFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
  });

export const mistakeDetailQueryOptions = (
  userId: string | undefined,
  questionId: string,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: mistakeDetailQueryKey(userId, questionId),
    queryFn: ({ signal }) =>
      fetchMyMistakeDetail(
        questionId,
        signal,
        tokenReaderFor(userId, getToken),
      ),
    retry: (count, error) =>
      mistakesFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });

export const mistakeSubjectsQueryOptions = (
  userId: string | undefined,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: mistakeSubjectsQueryKey(userId),
    queryFn: ({ signal }) =>
      fetchSubjectsForMistakes(signal, tokenReaderFor(userId, getToken)),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

export const mistakeSubjectTopicsQueryOptions = (
  userId: string | undefined,
  subjectId: string,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: mistakeSubjectTopicsQueryKey(userId, subjectId),
    queryFn: ({ signal }) =>
      fetchTopicsForMistakeSubject(
        subjectId,
        signal,
        tokenReaderFor(userId, getToken),
      ),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

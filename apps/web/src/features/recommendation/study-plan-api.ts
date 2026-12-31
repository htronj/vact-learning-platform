import { queryOptions } from '@tanstack/react-query';
import {
  studentStudyPlanResponseSchema,
  type StudentStudyPlanResponse,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';

export type StudyPlanFailure = 'unauthorized' | 'forbidden' | 'unavailable';

export class StudyPlanRequestError extends Error {
  constructor(readonly kind: StudyPlanFailure) {
    super(`Study plan request failed: ${kind}`);
    this.name = 'StudyPlanRequestError';
  }
}

export const studentStudyPlanQueryKey = (userId?: string) =>
  ['student-study-plan', userId ?? 'anonymous'] as const;

export const studyPlanFailureKind = (error: unknown): StudyPlanFailure =>
  error instanceof StudyPlanRequestError ? error.kind : 'unavailable';

async function parseStudyPlanResponse(
  response: Response,
  signal?: AbortSignal,
): Promise<StudentStudyPlanResponse> {
  if (response.status === 401) throw new StudyPlanRequestError('unauthorized');
  if (response.status === 403) throw new StudyPlanRequestError('forbidden');
  if (!response.ok) throw new StudyPlanRequestError('unavailable');

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new StudyPlanRequestError('unavailable');
  }

  const parsed = studentStudyPlanResponseSchema.safeParse(body);
  if (!parsed.success) throw new StudyPlanRequestError('unavailable');
  return parsed.data;
}

/** Loads GET /api/v1/study-plan with strict Zod validation and no-store caching. */
export async function fetchMyStudyPlan(
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<StudentStudyPlanResponse> {
  const token = await getToken();
  if (!token) throw new StudyPlanRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch('/api/v1/study-plan', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new StudyPlanRequestError('unavailable');
  }

  return parseStudyPlanResponse(response, signal);
}

/** Calls POST /api/v1/study-plan/generate and validates the persisted response. */
export async function generateMyStudyPlan(
  getToken: () => Promise<string | undefined> = readAccessToken,
  startDate?: string,
): Promise<StudentStudyPlanResponse> {
  const token = await getToken();
  if (!token) throw new StudyPlanRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch('/api/v1/study-plan/generate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(startDate ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(startDate ? { body: JSON.stringify({ startDate }) } : {}),
      cache: 'no-store',
    });
  } catch {
    throw new StudyPlanRequestError('unavailable');
  }

  return parseStudyPlanResponse(response);
}

export const studentStudyPlanQueryOptions = (
  userId?: string,
  getToken?: () => Promise<string | undefined>,
) => {
  const tokenReader =
    getToken ??
    (userId ? () => readAccessToken(userId) : () => Promise.resolve(undefined));
  return queryOptions({
    queryKey: studentStudyPlanQueryKey(userId),
    queryFn: ({ signal }) => fetchMyStudyPlan(signal, tokenReader),
    retry: (count, error) =>
      studyPlanFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
  });
};

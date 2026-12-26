import { queryOptions } from '@tanstack/react-query';
import {
  problemDetailsSchema,
  saveAttemptAnswersResponseSchema,
  studentAttemptPayloadSchema,
  submitAttemptResponseSchema,
  type StudentAttemptPayload,
  type SubmitAttemptResponse,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';
import type {
  AttemptAutosaveBatch,
  AttemptAutosaveResult,
} from './attempt-autosave-queue';

export type AttemptFailure =
  'not-found' | 'unauthorized' | 'forbidden' | 'unavailable';

export class AttemptRequestError extends Error {
  constructor(readonly kind: AttemptFailure) {
    super(`Attempt request failed: ${kind}`);
  }
}

export const attemptQueryKey = (attemptId: string, userId?: string) =>
  ['attempt', userId ?? 'anonymous', attemptId.toLowerCase()] as const;

export const attemptFailureKind = (error: unknown): AttemptFailure =>
  error instanceof AttemptRequestError ? error.kind : 'unavailable';

/** Loads GET /api/v1/attempts/{attemptId} for reload recovery. */
export async function fetchStudentAttempt(
  attemptId: string,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<StudentAttemptPayload> {
  const token = await getToken();
  if (!token) throw new AttemptRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/attempts/${encodeURIComponent(attemptId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      },
    );
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AttemptRequestError('unavailable');
  }

  if (response.status === 400 || response.status === 404) {
    throw new AttemptRequestError('not-found');
  }
  if (response.status === 401) {
    throw new AttemptRequestError('unauthorized');
  }
  if (response.status === 403) {
    throw new AttemptRequestError('forbidden');
  }
  if (!response.ok) {
    throw new AttemptRequestError('unavailable');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AttemptRequestError('unavailable');
  }

  const parsed = studentAttemptPayloadSchema.safeParse(body);
  if (!parsed.success) {
    throw new AttemptRequestError('unavailable');
  }
  return parsed.data;
}

/** Query options always refetching from the server on mount/reload. */
export const attemptQueryOptions = (
  attemptId: string,
  userId?: string,
  getToken?: () => Promise<string | undefined>,
) =>
  queryOptions({
    queryKey: attemptQueryKey(attemptId, userId),
    queryFn: ({ signal }) => fetchStudentAttempt(attemptId, signal, getToken),
    retry: (count, error) =>
      attemptFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    staleTime: 0,
  });

async function readProblemCode(response: Response): Promise<string | null> {
  try {
    const parsed = problemDetailsSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.code : null;
  } catch {
    return null;
  }
}

/** Sends PUT /api/v1/attempts/{attemptId}/answers for the autosave queue. */
export async function saveStudentAttemptAnswers(
  batch: AttemptAutosaveBatch,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<AttemptAutosaveResult> {
  const token = await getToken();
  if (!token) {
    return { status: 'conflict', code: 'UNAUTHORIZED' };
  }

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/attempts/${encodeURIComponent(batch.attemptId)}/answers`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify({
          expectedRevision: batch.expectedRevision,
          mutationId: batch.mutationId,
          items: batch.items,
        }),
      },
    );
  } catch {
    return { status: 'retryable_error' };
  }

  if (response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { status: 'retryable_error' };
    }
    const parsed = saveAttemptAnswersResponseSchema.safeParse(body);
    if (!parsed.success) {
      // Fail closed without looping retries when a 200 payload violates contract.
      return { status: 'conflict', code: 'INVALID_SAVE_RESPONSE' };
    }
    if (parsed.data.status !== 'IN_PROGRESS') {
      return {
        status: 'expired',
        revision: parsed.data.revision,
        serverNow: parsed.data.serverNow,
      };
    }
    return {
      status: 'saved',
      revision: parsed.data.revision,
      serverNow: parsed.data.serverNow,
    };
  }

  if (response.status === 409) {
    const code = await readProblemCode(response);
    if (code === 'ATTEMPT_EXPIRED') {
      return {
        status: 'expired',
        revision: batch.expectedRevision,
        serverNow: new Date().toISOString(),
      };
    }
    return { status: 'conflict', code: code ?? 'ATTEMPT_CONFLICT' };
  }

  if (
    response.status === 408 ||
    response.status === 429 ||
    response.status >= 500
  ) {
    return { status: 'retryable_error' };
  }

  const code = await readProblemCode(response);
  return { status: 'conflict', code: code ?? 'REQUEST_FAILED' };
}

export type SubmitAttemptResult =
  | { readonly status: 'submitted'; readonly data: SubmitAttemptResponse }
  | {
      readonly status:
        'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'unavailable';
      readonly code?: string;
    };

/** Sends POST /api/v1/attempts/{attemptId}/submit to finalize and grade an attempt. */
export async function submitStudentAttempt(
  attemptId: string,
  idempotencyKey: string,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<SubmitAttemptResult> {
  const token = await getToken();
  if (!token) {
    return { status: 'unauthorized' };
  }

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/attempts/${encodeURIComponent(attemptId)}/submit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': idempotencyKey,
        },
        cache: 'no-store',
      },
    );
  } catch {
    return { status: 'unavailable' };
  }

  if (response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { status: 'unavailable' };
    }
    const parsed = submitAttemptResponseSchema.safeParse(body);
    if (!parsed.success) {
      return { status: 'unavailable', code: 'INVALID_SUBMIT_RESPONSE' };
    }
    return { status: 'submitted', data: parsed.data };
  }

  if (response.status === 401) {
    return { status: 'unauthorized' };
  }
  if (response.status === 403) {
    return { status: 'forbidden' };
  }
  if (response.status === 400 || response.status === 404) {
    return { status: 'not-found' };
  }
  if (response.status === 409) {
    const code = await readProblemCode(response);
    return { status: 'conflict', code: code ?? 'ATTEMPT_CONFLICT' };
  }

  const code = await readProblemCode(response);
  return { status: 'unavailable', code: code ?? undefined };
}

import {
  problemDetailsSchema,
  saveAttemptAnswersBodySchema,
  saveAttemptAnswersResponseSchema,
  studentAttemptPayloadSchema,
  type SaveAttemptAnswersBody,
  type StudentAttemptPayload,
} from '@vact/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStudentAttempt, saveStudentAttemptAnswers } from './attempt-api';
import { createAttemptAutosaveQueue } from './attempt-autosave-queue';
import { hydrateAttemptPayload } from './attempt-hydration';

const attemptId = '00000000-0000-4000-8000-000000367001';
const aq1Id = '00000000-0000-4000-8000-000000367101';
const aq2Id = '00000000-0000-4000-8000-000000367102';
const opt1a = '00000000-0000-4000-8000-000000367201';
const opt1b = '00000000-0000-4000-8000-000000367202';
const opt2a = '00000000-0000-4000-8000-000000367301';
const opt2b = '00000000-0000-4000-8000-000000367302';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function canonicalHash(body: SaveAttemptAnswersBody): Promise<string> {
  const normalized = [...body.items]
    .map((item) => ({
      attemptQuestionId: item.attemptQuestionId.toLowerCase(),
      selectedOptionId: item.selectedOptionId
        ? item.selectedOptionId.toLowerCase()
        : null,
      isMarked: item.isMarked,
      timeSpentSeconds: item.timeSpentSeconds ?? null,
    }))
    .sort((a, b) =>
      a.attemptQuestionId < b.attemptQuestionId
        ? -1
        : a.attemptQuestionId > b.attemptQuestionId
          ? 1
          : 0,
    );
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(
      JSON.stringify({
        expectedRevision: body.expectedRevision,
        items: normalized,
      }),
    ),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

type StoredReceipt = {
  payloadHash: string;
  revision: number;
  savedCount: number;
};

type SentResponseRecord = {
  status: number;
  contentType: string | null;
  cacheControl: string | null;
  body: unknown;
};

type FaultMode = 'none' | 'offline' | 'drop-after-commit';

function createStatefulAttemptServer() {
  let revision = 0;
  let commitCount = 0;
  let requestSeq = 0;
  let clockTick = 0;
  let fault: FaultMode = 'none';
  let dropOnceCommitted = false;
  let holdNextPut: {
    started: ReturnType<typeof createDeferred<void>>;
    release: ReturnType<typeof createDeferred<void>>;
  } | null = null;

  const answers = new Map<
    string,
    { selectedOptionId: string | null; isMarked: boolean }
  >();
  const receipts = new Map<string, StoredReceipt>();
  const receivedRequests: SaveAttemptAnswersBody[] = [];
  const receivedHeaders: Array<{
    auth: string | null;
    contentType: string | null;
    cache: RequestCache | undefined;
  }> = [];
  const sentResponses: SentResponseRecord[] = [];

  const nextServerNow = () => {
    clockTick += 1;
    const mm = Math.floor(clockTick / 60) % 60;
    const ss = clockTick % 60;
    return `2026-12-30T08:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.000Z`;
  };

  const recordResponse = (res: Response, body: unknown) => {
    sentResponses.push({
      status: res.status,
      contentType: res.headers.get('Content-Type'),
      cacheControl: res.headers.get('Cache-Control'),
      body,
    });
    return res;
  };

  const problemResponse = (status: number, code: string, title: string) => {
    const body = problemDetailsSchema.parse({
      title,
      status,
      code,
      requestId: `00000000-0000-4000-8000-${String(++requestSeq).padStart(12, '0')}`,
    });
    const res = new Response(JSON.stringify(body), {
      status,
      headers: {
        'Content-Type': 'application/problem+json',
        'Cache-Control': 'no-store',
      },
    });
    return recordResponse(res, body);
  };

  const getPayload = (): StudentAttemptPayload =>
    studentAttemptPayloadSchema.parse({
      attemptId,
      examId: '00000000-0000-4000-8000-000000310001',
      examTitle: 'Đề kiểm thử autosave V-ACT',
      examVersionId: '00000000-0000-4000-8000-000000310101',
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      startedAt: '2026-12-30T08:00:00.000Z',
      expiresAt: '2026-12-30T09:30:00.000Z',
      serverNow: nextServerNow(),
      maxScore: 20,
      revision,
      questionCount: 2,
      questions: [
        {
          attemptQuestionId: aq1Id,
          sortOrder: 1,
          points: 10,
          subjectCode: 'vi',
          subjectName: 'Tiếng Việt',
          content: 'Câu hỏi 1',
          difficulty: 'EASY',
          estimatedSeconds: 45,
          groupVersionId: null,
          groupTitle: null,
          groupContent: null,
          options: [
            { id: opt1a, content: 'A' },
            { id: opt1b, content: 'B' },
          ],
          selectedOptionId: answers.get(aq1Id)?.selectedOptionId ?? null,
          isMarked: answers.get(aq1Id)?.isMarked ?? false,
          timeSpentSeconds: 0,
          answeredAt: answers.get(aq1Id)?.selectedOptionId
            ? '2026-12-30T08:00:05.000Z'
            : null,
        },
        {
          attemptQuestionId: aq2Id,
          sortOrder: 2,
          points: 10,
          subjectCode: 'math',
          subjectName: 'Toán học',
          content: 'Câu hỏi 2',
          difficulty: 'MEDIUM',
          estimatedSeconds: 60,
          groupVersionId: null,
          groupTitle: null,
          groupContent: null,
          options: [
            { id: opt2a, content: 'C' },
            { id: opt2b, content: 'D' },
          ],
          selectedOptionId: answers.get(aq2Id)?.selectedOptionId ?? null,
          isMarked: answers.get(aq2Id)?.isMarked ?? false,
          timeSpentSeconds: 0,
          answeredAt: answers.get(aq2Id)?.selectedOptionId
            ? '2026-12-30T08:00:06.000Z'
            : null,
        },
      ],
    });

  const handleFetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    receivedHeaders.push({
      auth: headers.get('Authorization'),
      contentType: headers.get('Content-Type'),
      cache: init?.cache,
    });

    if (method === 'PUT' && holdNextPut !== null) {
      const gate = holdNextPut;
      holdNextPut = null;
      gate.started.resolve();
      await gate.release.promise;
    }

    if (fault === 'offline') {
      throw new TypeError('Failed to fetch (offline)');
    }

    if (method === 'GET' && url === `/api/v1/attempts/${attemptId}`) {
      const body = getPayload();
      return recordResponse(
        Response.json(body, { headers: { 'Cache-Control': 'no-store' } }),
        body,
      );
    }

    if (
      method === 'PUT' &&
      url === `/api/v1/attempts/${attemptId}/answers` &&
      typeof init?.body === 'string'
    ) {
      const parsed = saveAttemptAnswersBodySchema.safeParse(
        JSON.parse(init.body),
      );
      if (!parsed.success) {
        return problemResponse(
          400,
          'INVALID_ATTEMPT_INPUT',
          'Invalid attempt input',
        );
      }
      const body = parsed.data;
      receivedRequests.push(body);
      const payloadHash = await canonicalHash(body);

      const existing = receipts.get(body.mutationId);
      if (existing) {
        if (existing.payloadHash !== payloadHash) {
          return problemResponse(
            409,
            'ATTEMPT_MUTATION_CONFLICT',
            'Mutation ID reused with different payload',
          );
        }
        const replayBody = saveAttemptAnswersResponseSchema.parse({
          attemptId,
          status: 'IN_PROGRESS',
          revision: existing.revision,
          serverNow: nextServerNow(),
          savedCount: existing.savedCount,
          isReplay: true,
        });
        return recordResponse(
          Response.json(replayBody, {
            headers: { 'Cache-Control': 'no-store' },
          }),
          replayBody,
        );
      }

      if (body.expectedRevision !== revision) {
        return problemResponse(
          409,
          'ATTEMPT_REVISION_CONFLICT',
          'Revision conflict',
        );
      }

      revision += 1;
      commitCount += 1;
      for (const item of body.items) {
        answers.set(item.attemptQuestionId.toLowerCase(), {
          selectedOptionId: item.selectedOptionId
            ? item.selectedOptionId.toLowerCase()
            : null,
          isMarked: item.isMarked,
        });
      }
      receipts.set(body.mutationId, {
        payloadHash,
        revision,
        savedCount: body.items.length,
      });

      if (fault === 'drop-after-commit' && !dropOnceCommitted) {
        dropOnceCommitted = true;
        throw new TypeError('Connection reset after server commit');
      }

      const savedBody = saveAttemptAnswersResponseSchema.parse({
        attemptId,
        status: 'IN_PROGRESS',
        revision,
        serverNow: nextServerNow(),
        savedCount: body.items.length,
        isReplay: false,
      });
      return recordResponse(
        Response.json(savedBody, {
          headers: { 'Cache-Control': 'no-store' },
        }),
        savedBody,
      );
    }

    return new Response(null, { status: 404 });
  };

  return {
    handleFetch,
    setFault: (next: FaultMode) => {
      fault = next;
    },
    holdNextPut: () => {
      const started = createDeferred<void>();
      const release = createDeferred<void>();
      holdNextPut = { started, release };
      return {
        started: started.promise,
        reject: release.reject,
        resolve: release.resolve,
      };
    },
    advanceRemoteRevision: (
      nextAnswers: Record<
        string,
        { selectedOptionId: string | null; isMarked: boolean }
      >,
    ) => {
      revision += 1;
      commitCount += 1;
      for (const [qId, val] of Object.entries(nextAnswers)) {
        answers.set(qId.toLowerCase(), val);
      }
    },
    getState: () => ({
      revision,
      commitCount,
      answers: new Map(answers),
      receivedRequests,
      receivedHeaders,
      sentResponses,
    }),
  };
}

describe('T036.7 autosave resilience (offline mid-flight, duplicate mutation_id, stale revision)', () => {
  const disposers: Array<() => void> = [];

  const track = <T extends { dispose: () => void }>(resource: T): T => {
    disposers.push(() => resource.dispose());
    return resource;
  };

  afterEach(() => {
    while (disposers.length > 0) {
      disposers.pop()?.();
    }
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('drops connection mid-flight while Q1 saves, merges Q2 edited in-flight with a fresh mutationId, and restores both on reload', async () => {
    vi.useFakeTimers();
    const server = createStatefulAttemptServer();
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.handleFetch);
    const seenStatuses: string[] = [];
    let seq = 0;

    const queue = track(
      createAttemptAutosaveQueue({
        attemptId,
        initialRevision: 0,
        debounceMs: 100,
        retryBaseDelayMs: 1_000,
        retryMaxDelayMs: 15_000,
        createMutationId: () => `mut-offline-${++seq}`,
        onStatusChange: (snap) => seenStatuses.push(snap.status),
        sendBatch: (batch) =>
          saveStudentAttemptAnswers(batch, async () => 'tok-1'),
      }),
    );

    // Hold Q1's PUT request in-flight, edit Q2 mid-flight, then drop network.
    const gate = server.holdNextPut();
    queue.enqueue({
      attemptQuestionId: aq1Id,
      selectedOptionId: opt1a,
      isMarked: false,
    });
    const firstInFlight = queue.flushNow();
    await gate.started;
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saving',
      isInFlight: true,
    });

    queue.enqueue({
      attemptQuestionId: aq2Id,
      selectedOptionId: opt2b,
      isMarked: true,
    });
    server.setFault('offline');
    gate.reject(new TypeError('Connection lost mid-flight'));
    await firstInFlight;

    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'NETWORK_ERROR',
      pendingCount: 2,
      retryCount: 1,
      nextRetryDelayMs: 1_000,
    });
    expect(server.getState().commitCount).toBe(0);

    // Stay offline past 30s+ of exponential backoff ticks.
    await vi.advanceTimersByTimeAsync(31_000);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'NETWORK_ERROR',
      pendingCount: 2,
      nextRetryDelayMs: 15_000,
    });
    expect(server.getState().commitCount).toBe(0);

    // Reconnect -> flushes both Q1 and Q2 atomically with fresh mutationId (mut-offline-2).
    server.setFault('none');
    await queue.notifyOnline();
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saved',
      acknowledgedRevision: 1,
      pendingCount: 0,
      lastErrorCode: null,
      retryCount: 0,
    });
    expect(server.getState().commitCount).toBe(1);
    const savedReq = server.getState().receivedRequests.at(-1);
    expect(savedReq?.mutationId).toBe('mut-offline-2');
    expect(savedReq?.items).toEqual(
      expect.arrayContaining([
        {
          attemptQuestionId: aq1Id,
          selectedOptionId: opt1a,
          isMarked: false,
        },
        {
          attemptQuestionId: aq2Id,
          selectedOptionId: opt2b,
          isMarked: true,
        },
      ]),
    );
    expect(server.getState().sentResponses.at(-1)).toMatchObject({
      status: 200,
      cacheControl: 'no-store',
    });
    expect(server.getState().receivedHeaders.at(-1)).toEqual({
      auth: 'Bearer tok-1',
      contentType: 'application/json',
      cache: 'no-store',
    });
    expect(seenStatuses).toContain('saving');
    expect(seenStatuses).toContain('error');
    expect(seenStatuses.at(-1)).toBe('saved');

    // Reload hydration returns both Q1 and Q2 at revision 1.
    const reloaded = hydrateAttemptPayload(
      await fetchStudentAttempt(
        attemptId,
        new AbortController().signal,
        async () => 'tok-1',
      ),
    );
    expect(reloaded.initialRevision).toBe(1);
    expect(reloaded.initialAnswers).toEqual({
      [aq1Id]: opt1a,
      [aq2Id]: opt2b,
    });
    expect(reloaded.initialMarkedIds).toEqual([aq2Id]);
  });

  it('replays duplicate mutation_id with wire isReplay=true without double write and rejects modified payload with 409', async () => {
    vi.useFakeTimers();
    const server = createStatefulAttemptServer();
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.handleFetch);
    let seq = 0;

    const queue = track(
      createAttemptAutosaveQueue({
        attemptId,
        initialRevision: 0,
        debounceMs: 100,
        retryBaseDelayMs: 1_000,
        createMutationId: () => `mut-dup-${++seq}`,
        sendBatch: (batch) =>
          saveStudentAttemptAnswers(batch, async () => 'tok-1'),
      }),
    );

    // Request 1 commits on server (rev 0 -> 1) but connection drops before client sees 200.
    server.setFault('drop-after-commit');
    queue.enqueue({
      attemptQuestionId: aq1Id,
      selectedOptionId: opt1b,
      isMarked: true,
    });
    await queue.flushNow();
    expect(server.getState().revision).toBe(1);
    expect(server.getState().commitCount).toBe(1);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'NETWORK_ERROR',
    });

    // Retry reuses exact same mutationId -> server replays 200 isReplay=true without double write.
    server.setFault('none');
    await queue.retryNow();
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saved',
      acknowledgedRevision: 1,
      pendingCount: 0,
      lastErrorCode: null,
    });
    expect(server.getState().revision).toBe(1);
    expect(server.getState().commitCount).toBe(1);
    expect(server.getState().receivedRequests.map((r) => r.mutationId)).toEqual(
      ['mut-dup-1', 'mut-dup-1'],
    );
    expect(server.getState().sentResponses[0]).toMatchObject({
      status: 200,
      cacheControl: 'no-store',
      body: { isReplay: true, revision: 1 },
    });

    // Reusing the same mutationId with a different payload returns 409 ATTEMPT_MUTATION_CONFLICT.
    const conflictResult = await saveStudentAttemptAnswers(
      {
        attemptId,
        expectedRevision: 0,
        mutationId: 'mut-dup-1',
        items: [
          {
            attemptQuestionId: aq1Id,
            selectedOptionId: opt1a,
            isMarked: false,
          },
        ],
      },
      async () => 'tok-1',
    );
    expect(conflictResult).toEqual({
      status: 'conflict',
      code: 'ATTEMPT_MUTATION_CONFLICT',
    });
    expect(server.getState().sentResponses[1]).toMatchObject({
      status: 409,
      contentType: 'application/problem+json',
      cacheControl: 'no-store',
      body: { code: 'ATTEMPT_MUTATION_CONFLICT' },
    });
    expect(server.getState().revision).toBe(1);
    expect(server.getState().answers.get(aq1Id)).toEqual({
      selectedOptionId: opt1b,
      isMarked: true,
    });
  });

  it('stops retrying on stale revision 409, preserves edits, and succeeds after syncRevision', async () => {
    vi.useFakeTimers();
    const server = createStatefulAttemptServer();
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.handleFetch);
    let seq = 0;

    // Another session advances server revision 0 -> 2.
    server.advanceRemoteRevision({
      [aq1Id]: { selectedOptionId: opt1a, isMarked: false },
    });
    server.advanceRemoteRevision({
      [aq2Id]: { selectedOptionId: opt2a, isMarked: false },
    });
    expect(server.getState().revision).toBe(2);

    const queue = track(
      createAttemptAutosaveQueue({
        attemptId,
        initialRevision: 0,
        debounceMs: 50,
        retryBaseDelayMs: 500,
        createMutationId: () => `mut-stale-${++seq}`,
        sendBatch: (batch) =>
          saveStudentAttemptAnswers(batch, async () => 'tok-1'),
      }),
    );

    queue.enqueue({
      attemptQuestionId: aq2Id,
      selectedOptionId: opt2b,
      isMarked: true,
    });
    await queue.flushNow();

    // Must stop on 409 ATTEMPT_REVISION_CONFLICT and NOT spin retries across 60s.
    await vi.advanceTimersByTimeAsync(60_000);
    await queue.notifyOnline();
    expect(server.getState().receivedRequests).toHaveLength(1);
    expect(server.getState().receivedRequests[0]).toMatchObject({
      expectedRevision: 0,
      mutationId: 'mut-stale-1',
    });
    expect(server.getState().sentResponses[0]).toMatchObject({
      status: 409,
      contentType: 'application/problem+json',
      cacheControl: 'no-store',
      body: { code: 'ATTEMPT_REVISION_CONFLICT' },
    });
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'ATTEMPT_REVISION_CONFLICT',
      pendingCount: 1,
      retryCount: 0,
      nextRetryDelayMs: null,
    });

    // Reconcile revision to 2 and retry -> succeeds at revision 3 without overwriting aq1Id.
    queue.syncRevision(2);
    await queue.flushNow();
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saved',
      acknowledgedRevision: 3,
      pendingCount: 0,
      lastErrorCode: null,
    });
    expect(server.getState().revision).toBe(3);
    expect(server.getState().receivedRequests[1]).toMatchObject({
      expectedRevision: 2,
      mutationId: 'mut-stale-2',
    });
    expect(server.getState().answers.get(aq1Id)).toEqual({
      selectedOptionId: opt1a,
      isMarked: false,
    });
    expect(server.getState().answers.get(aq2Id)).toEqual({
      selectedOptionId: opt2b,
      isMarked: true,
    });
  });
});

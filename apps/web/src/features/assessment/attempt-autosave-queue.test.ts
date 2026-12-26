import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAttemptAutosaveQueue,
  type AttemptAutosaveBatch,
  type AttemptAutosaveResult,
} from './attempt-autosave-queue';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('T036.1 createAttemptAutosaveQueue', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces 10 rapid changes within 2 seconds into a single batch request preserving timeSpentSeconds', async () => {
    vi.useFakeTimers();
    const sent: AttemptAutosaveBatch[] = [];
    let seq = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 0,
      debounceMs: 600,
      createMutationId: () => `mut-${++seq}`,
      sendBatch: async (batch) => {
        sent.push(batch);
        return {
          status: 'saved',
          revision: batch.expectedRevision + 1,
          serverNow: '2026-12-30T08:01:00.000Z',
        };
      },
    });

    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-0',
      isMarked: false,
      timeSpentSeconds: 18,
    });
    for (let i = 1; i <= 9; i += 1) {
      queue.enqueue({
        attemptQuestionId: i % 2 === 0 ? 'q-2' : 'q-1',
        selectedOptionId: `opt-${i}`,
        isMarked: i === 9,
      });
      await vi.advanceTimersByTimeAsync(150);
    }

    // Still inside debounce window after the 10th edit.
    expect(sent).toHaveLength(0);
    expect(queue.getSnapshot().pendingCount).toBe(2);

    await vi.advanceTimersByTimeAsync(600);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      attemptId: 'att-1',
      expectedRevision: 0,
      mutationId: 'mut-1',
      items: [
        {
          attemptQuestionId: 'q-1',
          selectedOptionId: 'opt-9',
          isMarked: true,
          timeSpentSeconds: 18,
        },
        {
          attemptQuestionId: 'q-2',
          selectedOptionId: 'opt-8',
          isMarked: false,
        },
      ],
    });
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saved',
      acknowledgedRevision: 1,
      pendingCount: 0,
      isInFlight: false,
      lastServerNow: '2026-12-30T08:01:00.000Z',
      lastErrorCode: null,
    });
    queue.dispose();
  });

  it('keeps strictly one request in-flight per tab and flushes queued edits with updated revision', async () => {
    vi.useFakeTimers();
    const sent: AttemptAutosaveBatch[] = [];
    const firstDeferred = createDeferred<AttemptAutosaveResult>();
    let seq = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 0,
      debounceMs: 200,
      createMutationId: () => `mut-${++seq}`,
      sendBatch: async (batch) => {
        sent.push(batch);
        if (sent.length === 1) return firstDeferred.promise;
        return {
          status: 'saved',
          revision: batch.expectedRevision + 1,
          serverNow: '2026-12-30T08:02:00.000Z',
        };
      },
    });

    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: null,
      isMarked: true,
    });
    const firstFlush = queue.flushNow();
    expect(queue.getSnapshot().isInFlight).toBe(true);
    await Promise.resolve();
    expect(sent).toHaveLength(1);

    // Enqueue and attempt manual flush while first request is still in-flight.
    queue.enqueue({
      attemptQuestionId: 'q-2',
      selectedOptionId: 'opt-b',
      isMarked: false,
    });
    const secondFlushAttempt = queue.flushNow();
    expect(secondFlushAttempt).toBe(firstFlush);
    expect(sent).toHaveLength(1);

    // Complete first request -> queued q-2 flushes automatically with revision 1 and mut-2.
    firstDeferred.resolve({
      status: 'saved',
      revision: 1,
      serverNow: '2026-12-30T08:01:30.000Z',
    });
    await firstFlush;
    await vi.advanceTimersByTimeAsync(0);

    expect(sent).toHaveLength(2);
    expect(sent[0]?.items[0]).toEqual({
      attemptQuestionId: 'q-1',
      selectedOptionId: null,
      isMarked: true,
    });
    expect(sent[1]).toEqual({
      attemptId: 'att-1',
      expectedRevision: 1,
      mutationId: 'mut-2',
      items: [
        {
          attemptQuestionId: 'q-2',
          selectedOptionId: 'opt-b',
          isMarked: false,
        },
      ],
    });
    expect(queue.getSnapshot().acknowledgedRevision).toBe(2);
    queue.dispose();
  });

  it('re-merges failed items without clobbering newer in-flight edits and generates a fresh mutationId', async () => {
    vi.useFakeTimers();
    const sent: AttemptAutosaveBatch[] = [];
    const deferred = createDeferred<AttemptAutosaveResult>();
    let seq = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 3,
      debounceMs: 200,
      createMutationId: () => `mut-${++seq}`,
      sendBatch: async (batch) => {
        sent.push(batch);
        if (sent.length === 1) return deferred.promise;
        return {
          status: 'saved',
          revision: 4,
          serverNow: '2026-12-30T08:03:00.000Z',
        };
      },
    });

    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-old',
      isMarked: false,
    });
    queue.enqueue({
      attemptQuestionId: 'q-2',
      selectedOptionId: 'opt-2',
      isMarked: true,
    });
    const failingFlush = queue.flushNow();
    await Promise.resolve();

    // User changes q-1 while batch 1 is in-flight.
    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-new',
      isMarked: false,
    });

    deferred.reject(new Error('offline'));
    await failingFlush;

    expect(queue.getSnapshot().status).toBe('error');
    expect(queue.getSnapshot().lastErrorCode).toBe('NETWORK_ERROR');
    expect(queue.getSnapshot().pendingCount).toBe(2);

    // Retry sends new q-1 alongside preserved q-2 with fresh mutationId.
    await queue.flushNow();
    expect(sent).toHaveLength(2);
    expect(sent[1]?.mutationId).toBe('mut-2');
    expect(sent[1]?.items).toHaveLength(2);
    expect(sent[1]?.items).toEqual(
      expect.arrayContaining([
        {
          attemptQuestionId: 'q-1',
          selectedOptionId: 'opt-new',
          isMarked: false,
        },
        { attemptQuestionId: 'q-2', selectedOptionId: 'opt-2', isMarked: true },
      ]),
    );
    queue.dispose();
  });

  it('handles conflict without clobbering edits, clears error on syncRevision, and does not auto-flush', async () => {
    vi.useFakeTimers();
    const sent: AttemptAutosaveBatch[] = [];
    const deferred = createDeferred<AttemptAutosaveResult>();
    let seq = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 1,
      debounceMs: 200,
      createMutationId: () => `mut-${++seq}`,
      sendBatch: async (batch) => {
        sent.push(batch);
        if (sent.length === 1) return deferred.promise;
        return {
          status: 'saved',
          revision: batch.expectedRevision + 1,
          serverNow: '2026-12-30T08:04:00.000Z',
        };
      },
    });

    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    const first = queue.flushNow();
    await Promise.resolve();
    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-b',
      isMarked: true,
    });

    deferred.resolve({ status: 'conflict', code: 'ATTEMPT_REVISION_CONFLICT' });
    await first;
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'ATTEMPT_REVISION_CONFLICT',
      pendingCount: 1,
    });

    // No automatic retry after conflict.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent).toHaveLength(1);

    // Syncing revision clears conflict error and next flush uses new revision & fresh mutationId.
    queue.syncRevision(5);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'pending',
      acknowledgedRevision: 5,
      lastErrorCode: null,
    });
    await queue.flushNow();
    expect(sent[1]).toEqual({
      attemptId: 'att-1',
      expectedRevision: 5,
      mutationId: 'mut-2',
      items: [
        { attemptQuestionId: 'q-1', selectedOptionId: 'opt-b', isMarked: true },
      ],
    });
    queue.dispose();
  });

  it('reuses mutationId on unchanged retry, rotates it on post-failure edit, and clears queued edits on expired', async () => {
    vi.useFakeTimers();
    const sent: AttemptAutosaveBatch[] = [];
    const expireDeferred = createDeferred<AttemptAutosaveResult>();
    let seq = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 0,
      debounceMs: 200,
      createMutationId: () => `mut-${++seq}`,
      sendBatch: async (batch) => {
        sent.push(batch);
        if (sent.length <= 2) return { status: 'retryable_error' };
        return expireDeferred.promise;
      },
    });

    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    await queue.flushNow();
    expect(sent[0]?.mutationId).toBe('mut-1');

    // Retry unchanged failed batch -> reuses mut-1.
    await queue.flushNow();
    expect(sent[1]?.mutationId).toBe('mut-1');

    // Modify after failure -> clears error and rotates to mut-2.
    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-c',
      isMarked: true,
    });
    expect(queue.getSnapshot().lastErrorCode).toBeNull();
    const expiringFlush = queue.flushNow();
    await Promise.resolve();
    expect(sent[2]?.mutationId).toBe('mut-2');

    // Edit queued while expiring batch is in-flight must be cleared on expired.
    queue.enqueue({
      attemptQuestionId: 'q-2',
      selectedOptionId: 'opt-b',
      isMarked: false,
    });
    expireDeferred.resolve({
      status: 'expired',
      revision: 0,
      serverNow: '2026-12-30T08:45:00.000Z',
    });
    await expiringFlush;
    await vi.advanceTimersByTimeAsync(1_000);

    expect(sent).toHaveLength(3);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'expired',
      isLocked: true,
      pendingCount: 0,
    });
    queue.dispose();
  });

  it('suppresses emissions and follow-up flushes when disposed during an in-flight request', async () => {
    vi.useFakeTimers();
    const deferred = createDeferred<AttemptAutosaveResult>();
    const onStatusChange = vi.fn();
    const sendBatch = vi.fn(async () => deferred.promise);

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-1',
      initialRevision: 0,
      debounceMs: 500,
      sendBatch,
      onStatusChange,
    });
    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    const inFlightPromise = queue.flushNow();
    await Promise.resolve();
    queue.enqueue({
      attemptQuestionId: 'q-2',
      selectedOptionId: 'opt-b',
      isMarked: false,
    });

    const emissionsBeforeDispose = onStatusChange.mock.calls.length;
    queue.dispose();

    deferred.resolve({
      status: 'saved',
      revision: 1,
      serverNow: '2026-12-30T08:01:00.000Z',
    });
    await inFlightPromise;
    await vi.advanceTimersByTimeAsync(1_000);

    expect(onStatusChange).toHaveBeenCalledTimes(emissionsBeforeDispose);
    expect(sendBatch).toHaveBeenCalledTimes(1);
  });
});

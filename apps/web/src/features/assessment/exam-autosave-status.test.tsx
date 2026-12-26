import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAttemptAutosaveQueue,
  type AttemptAutosaveBatch,
} from './attempt-autosave-queue';
import {
  ExamAutosaveStatus,
  getAutosaveStatusBadge,
} from './exam-autosave-status';
import { ExamRoomShell } from './exam-room-shell';
import { sampleExamAttempt } from './sample-exam';

describe('T036.5 autosave exponential backoff and status UI', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries with bounded exponential backoff across a 35s+ offline window and recovers all edits in order', async () => {
    vi.useFakeTimers();
    let online = false;
    let seq = 0;
    const sentBatches: AttemptAutosaveBatch[] = [];
    const seenStatuses: string[] = [];

    const queue = createAttemptAutosaveQueue({
      attemptId: 'att-offline',
      initialRevision: 0,
      debounceMs: 200,
      retryBaseDelayMs: 1_000,
      retryMaxDelayMs: 15_000,
      retryBackoffFactor: 2,
      createMutationId: () => `mut-${++seq}`,
      onStatusChange: (snapshot) => {
        seenStatuses.push(snapshot.status);
      },
      sendBatch: async (batch) => {
        sentBatches.push(batch);
        if (!online) {
          return { status: 'retryable_error' };
        }
        return {
          status: 'saved',
          revision: batch.expectedRevision + 1,
          serverNow: '2026-12-30T08:10:00.000Z',
        };
      },
    });

    // Initial edit while offline.
    queue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    expect(queue.getSnapshot().status).toBe('pending');

    // Debounce fires -> attempt 1 fails -> schedules 1s backoff.
    await vi.advanceTimersByTimeAsync(200);
    expect(sentBatches).toHaveLength(1);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      retryCount: 1,
      nextRetryDelayMs: 1_000,
    });

    // 1s -> attempt 2 fails -> schedules 2s backoff.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sentBatches).toHaveLength(2);
    expect(sentBatches[1]?.mutationId).toBe('mut-1');
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      retryCount: 2,
      nextRetryDelayMs: 2_000,
    });

    // 2s -> attempt 3 fails -> schedules 4s backoff.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sentBatches).toHaveLength(3);
    expect(queue.getSnapshot().nextRetryDelayMs).toBe(4_000);

    // 4s -> attempt 4 fails -> schedules 8s backoff.
    await vi.advanceTimersByTimeAsync(4_000);
    expect(sentBatches).toHaveLength(4);
    expect(queue.getSnapshot().nextRetryDelayMs).toBe(8_000);

    // 8s -> attempt 5 fails -> schedules 15s (capped) backoff.
    await vi.advanceTimersByTimeAsync(8_000);
    expect(sentBatches).toHaveLength(5);
    expect(queue.getSnapshot().nextRetryDelayMs).toBe(15_000);

    // 15s (30.2s total offline) -> attempt 6 fails -> stays capped at 15s.
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sentBatches).toHaveLength(6);
    expect(queue.getSnapshot().nextRetryDelayMs).toBe(15_000);

    // Wait another 15s (45.2s total offline) -> attempt 7 fails -> still capped at 15s.
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sentBatches).toHaveLength(7);
    expect(queue.getSnapshot().nextRetryDelayMs).toBe(15_000);

    // Student adds q-2 while still offline -> debounce replaces retry timer, fresh mutationId.
    queue.enqueue({
      attemptQuestionId: 'q-2',
      selectedOptionId: 'opt-b',
      isMarked: true,
    });
    expect(queue.getSnapshot().nextRetryDelayMs).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(sentBatches).toHaveLength(8);
    expect(sentBatches[7]?.mutationId).toBe('mut-2');
    expect(sentBatches[7]?.items).toEqual([
      { attemptQuestionId: 'q-1', selectedOptionId: 'opt-a', isMarked: false },
      { attemptQuestionId: 'q-2', selectedOptionId: 'opt-b', isMarked: true },
    ]);
    expect(queue.getSnapshot().status).toBe('error');

    // Network comes back online -> notifyOnline() flushes immediately and saves both edits.
    online = true;
    await queue.notifyOnline();
    expect(sentBatches).toHaveLength(9);
    expect(sentBatches[8]?.mutationId).toBe('mut-2');
    expect(queue.getSnapshot()).toMatchObject({
      status: 'saved',
      acknowledgedRevision: 1,
      pendingCount: 0,
      retryCount: 0,
      nextRetryDelayMs: null,
      lastErrorCode: null,
    });
    expect(seenStatuses[0]).toBe('pending');
    expect(seenStatuses).toContain('saving');
    expect(seenStatuses).toContain('error');
    expect(seenStatuses.at(-1)).toBe('saved');

    // No stray retry timers fire after recovery.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sentBatches).toHaveLength(9);
    queue.dispose();
  });

  it('sanitizes backoff delay, jitter throws, and retryBaseDelayMs=0 overflow', async () => {
    vi.useFakeTimers();
    const zeroQueue = createAttemptAutosaveQueue({
      attemptId: 'att-zero',
      initialRevision: 0,
      debounceMs: 10,
      retryBaseDelayMs: 0,
      retryMaxDelayMs: 5_000,
      getRetryJitterMs: () => {
        throw new Error('bad jitter');
      },
      sendBatch: async () => ({ status: 'retryable_error' }),
    });
    zeroQueue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(zeroQueue.getSnapshot().nextRetryDelayMs).toBe(0);
    zeroQueue.dispose();

    const cappedQueue = createAttemptAutosaveQueue({
      attemptId: 'att-cap',
      initialRevision: 0,
      debounceMs: 10,
      retryBaseDelayMs: 1_000,
      retryMaxDelayMs: 500,
      getRetryJitterMs: () => 99_999,
      sendBatch: async () => ({ status: 'retryable_error' }),
    });
    cappedQueue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(cappedQueue.getSnapshot().nextRetryDelayMs).toBe(1_000);
    cappedQueue.dispose();
  });

  it('does not auto-retry on non-retryable conflict or expired responses', async () => {
    vi.useFakeTimers();
    const conflictSend = vi.fn(async () => ({
      status: 'conflict' as const,
      code: 'ATTEMPT_REVISION_CONFLICT',
    }));
    const conflictQueue = createAttemptAutosaveQueue({
      attemptId: 'att-conflict',
      initialRevision: 0,
      debounceMs: 50,
      sendBatch: conflictSend,
    });
    conflictQueue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    await vi.advanceTimersByTimeAsync(50);
    await conflictQueue.notifyOnline();
    await conflictQueue.retryNow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(conflictSend).toHaveBeenCalledTimes(1);
    expect(conflictQueue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'ATTEMPT_REVISION_CONFLICT',
      retryCount: 0,
      nextRetryDelayMs: null,
    });
    conflictQueue.dispose();

    const expiredSend = vi.fn(async () => ({
      status: 'expired' as const,
      revision: 0,
      serverNow: '2026-12-30T08:45:00.000Z',
    }));
    const expiredQueue = createAttemptAutosaveQueue({
      attemptId: 'att-expired',
      initialRevision: 0,
      debounceMs: 50,
      sendBatch: expiredSend,
    });
    expiredQueue.enqueue({
      attemptQuestionId: 'q-1',
      selectedOptionId: 'opt-a',
      isMarked: false,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(expiredSend).toHaveBeenCalledTimes(1);
    expect(expiredQueue.getSnapshot()).toMatchObject({
      status: 'expired',
      isLocked: true,
      retryCount: 0,
      nextRetryDelayMs: null,
    });
    expiredQueue.dispose();
  });

  it('renders Vietnamese Đã lưu, Đang lưu, Chưa lưu status badges and retry button in ExamRoomShell', () => {
    expect(getAutosaveStatusBadge('idle').label).toBe('Đã lưu');
    expect(getAutosaveStatusBadge('saved').label).toBe('Đã lưu');
    expect(getAutosaveStatusBadge('saving').label).toBe('Đang lưu');
    expect(getAutosaveStatusBadge('pending').label).toBe('Chưa lưu');
    expect(getAutosaveStatusBadge('error', 'NETWORK_ERROR')).toMatchObject({
      label: 'Chưa lưu',
      canRetry: true,
    });
    expect(
      getAutosaveStatusBadge('error', 'ATTEMPT_REVISION_CONFLICT'),
    ).toMatchObject({
      label: 'Chưa lưu',
      canRetry: false,
    });
    expect(
      getAutosaveStatusBadge('error', 'ATTEMPT_ALREADY_FINALIZED').canRetry,
    ).toBe(false);
    expect(
      getAutosaveStatusBadge('error', 'ATTEMPT_MUTATION_CONFLICT').canRetry,
    ).toBe(false);
    expect(getAutosaveStatusBadge('error', 'ATTEMPT_EXPIRED').canRetry).toBe(
      false,
    );
    expect(getAutosaveStatusBadge('expired')).toMatchObject({
      label: 'Hết giờ · Đã khóa',
      dataStatus: 'expired',
      canRetry: false,
    });

    const savedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} autosaveStatus="saved" />
      </MemoryRouter>,
    );
    expect(savedHtml).toContain('Đã lưu');
    expect(savedHtml).toContain('data-autosave-status="saved"');
    expect(savedHtml).not.toContain('Thử lại');

    const savingHtml = renderToStaticMarkup(
      <ExamAutosaveStatus status="saving" />,
    );
    expect(savingHtml).toContain('Đang lưu');
    expect(savingHtml).toContain('role="status"');
    expect(savingHtml).toContain('aria-live="polite"');
    expect(savingHtml).toContain('data-autosave-status="saving"');

    const errorHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          autosaveStatus="error"
          autosaveErrorCode="NETWORK_ERROR"
          autosaveRetryCount={3}
          onRetryAutosave={() => {}}
        />
      </MemoryRouter>,
    );
    expect(errorHtml).toContain('Chưa lưu');
    expect(errorHtml).toContain('data-autosave-status="unsaved"');
    expect(errorHtml).toContain('aria-label="Thử lại lưu đáp án"');
    expect(errorHtml).toContain('Thử lại');
    expect(errorHtml).toContain('đã thử lại 3 lần');
  });
});

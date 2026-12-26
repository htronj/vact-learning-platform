import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createAttemptAutosaveQueue,
  isRetryableAutosaveErrorCode,
  type AttemptAnswerChange,
  type AttemptAutosaveBatch,
  type AttemptAutosaveResult,
  type AutosaveQueueSnapshot,
  type AutosaveQueueStatus,
} from './attempt-autosave-queue';

export interface AutosaveStatusBadgeInfo {
  readonly label: string;
  readonly dataStatus: 'saved' | 'saving' | 'unsaved' | 'expired';
  readonly tone: 'success' | 'primary' | 'warning' | 'danger';
  readonly canRetry: boolean;
}

/**
 * Maps internal autosave queue state to Vietnamese status UI copy:
 * Đã lưu, Đang lưu, Chưa lưu (and locked expired state).
 */
export function getAutosaveStatusBadge(
  status: AutosaveQueueStatus,
  errorCode?: string | null,
): AutosaveStatusBadgeInfo {
  switch (status) {
    case 'idle':
    case 'saved':
      return {
        label: 'Đã lưu',
        dataStatus: 'saved',
        tone: 'success',
        canRetry: false,
      };
    case 'saving':
      return {
        label: 'Đang lưu',
        dataStatus: 'saving',
        tone: 'primary',
        canRetry: false,
      };
    case 'pending':
      return {
        label: 'Chưa lưu',
        dataStatus: 'unsaved',
        tone: 'warning',
        canRetry: false,
      };
    case 'error':
      return {
        label: 'Chưa lưu',
        dataStatus: 'unsaved',
        tone: 'danger',
        canRetry: isRetryableAutosaveErrorCode(errorCode),
      };
    case 'expired':
      return {
        label: 'Hết giờ · Đã khóa',
        dataStatus: 'expired',
        tone: 'danger',
        canRetry: false,
      };
  }
}

export interface ExamAutosaveStatusProps {
  status: AutosaveQueueStatus;
  errorCode?: string | null;
  retryCount?: number;
  onRetry?: () => void;
}

/**
 * Compact header indicator displaying attempt persistence state and an
 * optional manual retry action when a transient error occurs.
 */
export function ExamAutosaveStatus({
  status,
  errorCode = null,
  retryCount = 0,
  onRetry,
}: ExamAutosaveStatusProps) {
  const badge = getAutosaveStatusBadge(status, errorCode);
  const title =
    status === 'error' && retryCount > 0
      ? `Chưa lưu được (đã thử lại ${retryCount} lần)`
      : badge.label;

  return (
    <span className="row wrap exam-autosave-status">
      <span
        className={`badge ${badge.tone}`}
        role="status"
        aria-live="polite"
        aria-label={title}
        data-autosave-status={badge.dataStatus}
        title={title}
      >
        {badge.label}
      </span>
      {badge.canRetry && onRetry && (
        <button
          type="button"
          className="button small"
          onClick={onRetry}
          aria-label="Thử lại lưu đáp án"
        >
          Thử lại
        </button>
      )}
    </span>
  );
}

export interface UseAttemptAutosaveOptions {
  attemptId: string;
  initialRevision: number;
  debounceMs?: number;
  sendBatch: (batch: AttemptAutosaveBatch) => Promise<AttemptAutosaveResult>;
}

/**
 * React hook owning a single-flight autosave queue per `attemptId`.
 * Initial revision and debounce are read only when creating the queue so
 * subsequent refetches never discard pending edits; callers should reconcile
 * newer server revisions via `syncRevision()`.
 */
export function useAttemptAutosave({
  attemptId,
  initialRevision,
  debounceMs,
  sendBatch,
}: UseAttemptAutosaveOptions) {
  const sendBatchRef = useRef(sendBatch);
  const initialRevisionRef = useRef(initialRevision);
  const debounceMsRef = useRef(debounceMs);

  useEffect(() => {
    sendBatchRef.current = sendBatch;
  }, [sendBatch]);

  useEffect(() => {
    initialRevisionRef.current = initialRevision;
  }, [initialRevision]);

  useEffect(() => {
    debounceMsRef.current = debounceMs;
  }, [debounceMs]);

  const queueRef = useRef<ReturnType<typeof createAttemptAutosaveQueue> | null>(
    null,
  );
  const [snapshot, setSnapshot] = useState<AutosaveQueueSnapshot>(() => ({
    status: 'idle',
    acknowledgedRevision: Number.isFinite(initialRevision)
      ? Math.max(0, Math.floor(initialRevision))
      : 0,
    pendingCount: 0,
    isInFlight: false,
    isLocked: false,
    lastServerNow: null,
    lastErrorCode: null,
    retryCount: 0,
    nextRetryDelayMs: null,
  }));

  useEffect(() => {
    const queue = createAttemptAutosaveQueue({
      attemptId,
      initialRevision: initialRevisionRef.current,
      debounceMs: debounceMsRef.current,
      sendBatch: (batch) => sendBatchRef.current(batch),
      onStatusChange: setSnapshot,
    });
    queueRef.current = queue;
    setSnapshot(queue.getSnapshot());

    const handleOnline = () => {
      void queue.notifyOnline();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      queue.dispose();
      if (queueRef.current === queue) {
        queueRef.current = null;
      }
    };
  }, [attemptId]);

  const enqueue = useCallback(
    (change: AttemptAnswerChange) => queueRef.current?.enqueue(change),
    [],
  );
  const flushNow = useCallback(
    () => queueRef.current?.flushNow() ?? Promise.resolve(),
    [],
  );
  const flushAll = useCallback(async (): Promise<AutosaveQueueSnapshot> => {
    if (queueRef.current) {
      return queueRef.current.flushAll();
    }
    return {
      status: 'idle',
      acknowledgedRevision: Number.isFinite(initialRevisionRef.current)
        ? Math.max(0, Math.floor(initialRevisionRef.current))
        : 0,
      pendingCount: 0,
      isInFlight: false,
      isLocked: false,
      lastServerNow: null,
      lastErrorCode: null,
      retryCount: 0,
      nextRetryDelayMs: null,
    };
  }, []);
  const retryNow = useCallback(
    () => queueRef.current?.retryNow() ?? Promise.resolve(),
    [],
  );
  const syncRevision = useCallback(
    (revision: number) => queueRef.current?.syncRevision(revision),
    [],
  );
  const resetToServerState = useCallback(
    (revision: number) => queueRef.current?.resetToServerState(revision),
    [],
  );

  return {
    snapshot,
    enqueue,
    flushNow,
    flushAll,
    retryNow,
    syncRevision,
    resetToServerState,
  };
}

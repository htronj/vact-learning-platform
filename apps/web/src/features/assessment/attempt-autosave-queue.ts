export interface AttemptAnswerChange {
  readonly attemptQuestionId: string;
  readonly selectedOptionId: string | null;
  readonly isMarked: boolean;
  readonly timeSpentSeconds?: number;
}

export interface AttemptAutosaveBatch {
  readonly attemptId: string;
  readonly expectedRevision: number;
  readonly mutationId: string;
  readonly items: readonly AttemptAnswerChange[];
}

export type AttemptAutosaveResult =
  | {
      readonly status: 'saved';
      readonly revision: number;
      readonly serverNow: string;
    }
  | {
      readonly status: 'expired';
      readonly revision: number;
      readonly serverNow: string;
    }
  | { readonly status: 'conflict'; readonly code: string }
  | { readonly status: 'retryable_error' };

export type AutosaveQueueStatus =
  'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'expired';

export interface AutosaveQueueSnapshot {
  readonly status: AutosaveQueueStatus;
  readonly acknowledgedRevision: number;
  readonly pendingCount: number;
  readonly isInFlight: boolean;
  readonly isLocked: boolean;
  readonly lastServerNow: string | null;
  readonly lastErrorCode: string | null;
}

export interface AttemptAutosaveQueueOptions {
  readonly attemptId: string;
  readonly initialRevision: number;
  readonly debounceMs?: number;
  readonly sendBatch: (
    batch: AttemptAutosaveBatch,
  ) => Promise<AttemptAutosaveResult>;
  readonly createMutationId?: () => string;
  readonly onStatusChange?: (snapshot: AutosaveQueueSnapshot) => void;
}

const DEFAULT_DEBOUNCE_MS = 600;

function sanitizeDebounceMs(debounceMs: number | undefined): number {
  if (debounceMs === undefined || !Number.isFinite(debounceMs)) {
    return DEFAULT_DEBOUNCE_MS;
  }
  return Math.max(0, debounceMs);
}

function sanitizeRevision(revision: number): number {
  if (!Number.isFinite(revision)) return 0;
  return Math.max(0, Math.floor(revision));
}

function defaultCreateMutationId(): string {
  return crypto.randomUUID();
}

/**
 * Single-flight, debounced autosave queue for one exam attempt tab.
 * Coalesces rapid edits per `attemptQuestionId` and guarantees at most one
 * batch request is in-flight at any moment.
 */
export function createAttemptAutosaveQueue({
  attemptId,
  initialRevision,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  sendBatch,
  createMutationId = defaultCreateMutationId,
  onStatusChange,
}: AttemptAutosaveQueueOptions) {
  const safeDebounceMs = sanitizeDebounceMs(debounceMs);
  const pendingMap = new Map<string, AttemptAnswerChange>();

  let acknowledgedRevision = sanitizeRevision(initialRevision);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let failedBatchMutationId: string | null = null;
  let status: AutosaveQueueStatus = 'idle';
  let lastServerNow: string | null = null;
  let lastErrorCode: string | null = null;
  let lockedExpired = false;
  let disposed = false;

  const getSnapshot = (): AutosaveQueueSnapshot => ({
    status,
    acknowledgedRevision,
    pendingCount: pendingMap.size,
    isInFlight: inFlight !== null,
    isLocked: lockedExpired,
    lastServerNow,
    lastErrorCode,
  });

  const emit = () => {
    onStatusChange?.(getSnapshot());
  };

  const clearDebounce = () => {
    if (debounceTimer !== null) {
      globalThis.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const scheduleFlush = (delayMs: number) => {
    clearDebounce();
    if (
      disposed ||
      lockedExpired ||
      inFlight !== null ||
      pendingMap.size === 0
    ) {
      return;
    }
    debounceTimer = globalThis.setTimeout(() => {
      debounceTimer = null;
      void flushNow();
    }, delayMs);
  };

  const mergeFailedItems = (items: readonly AttemptAnswerChange[]) => {
    for (const item of items) {
      // Preserve newer edits made while the failed batch was in-flight.
      if (!pendingMap.has(item.attemptQuestionId)) {
        pendingMap.set(item.attemptQuestionId, item);
      }
    }
  };

  const flushNow = (): Promise<void> => {
    if (disposed || lockedExpired) {
      return Promise.resolve();
    }
    if (inFlight !== null) {
      return inFlight;
    }
    if (pendingMap.size === 0) {
      return Promise.resolve();
    }

    clearDebounce();
    const items = Array.from(pendingMap.values());
    pendingMap.clear();

    const mutationId = failedBatchMutationId ?? createMutationId();
    failedBatchMutationId = null;

    const batch: AttemptAutosaveBatch = {
      attemptId,
      expectedRevision: acknowledgedRevision,
      mutationId,
      items,
    };

    status = 'saving';
    lastErrorCode = null;

    const request = Promise.resolve()
      .then(() => sendBatch(batch))
      .then(
        (result): AttemptAutosaveResult => result,
        (): AttemptAutosaveResult => ({ status: 'retryable_error' }),
      )
      .then((result) => {
        if (disposed) {
          return;
        }

        if (result.status === 'saved') {
          acknowledgedRevision = Math.max(
            acknowledgedRevision,
            sanitizeRevision(result.revision),
          );
          lastServerNow = result.serverNow;
          lastErrorCode = null;
          status = pendingMap.size > 0 ? 'pending' : 'saved';
        } else if (result.status === 'expired') {
          acknowledgedRevision = Math.max(
            acknowledgedRevision,
            sanitizeRevision(result.revision),
          );
          lastServerNow = result.serverNow;
          lockedExpired = true;
          pendingMap.clear();
          clearDebounce();
          status = 'expired';
        } else if (result.status === 'conflict') {
          mergeFailedItems(items);
          failedBatchMutationId = null;
          lastErrorCode = result.code;
          status = 'error';
        } else {
          const modifiedDuringInFlight = pendingMap.size > 0;
          mergeFailedItems(items);
          // Reuse mutationId only when the retried batch payload is identical.
          failedBatchMutationId = modifiedDuringInFlight ? null : mutationId;
          lastErrorCode = 'NETWORK_ERROR';
          status = 'error';
        }
      })
      .finally(() => {
        inFlight = null;
        if (!disposed) {
          emit();
          if (!lockedExpired && status !== 'error' && pendingMap.size > 0) {
            scheduleFlush(0);
          }
        }
      });

    inFlight = request;
    emit();
    return request;
  };

  return {
    enqueue: (change: AttemptAnswerChange) => {
      if (disposed || lockedExpired) return;
      const existing = pendingMap.get(change.attemptQuestionId);
      const merged: AttemptAnswerChange =
        change.timeSpentSeconds === undefined &&
        existing?.timeSpentSeconds !== undefined
          ? { ...change, timeSpentSeconds: existing.timeSpentSeconds }
          : { ...change };
      pendingMap.set(change.attemptQuestionId, merged);
      // When a brand-new edit modifies the pending set after a retryable failure,
      // generate a fresh mutationId on the next flush so payload hash never collides.
      if (failedBatchMutationId !== null) {
        failedBatchMutationId = null;
      }
      if (inFlight === null) {
        status = 'pending';
        lastErrorCode = null;
        emit();
        scheduleFlush(safeDebounceMs);
      } else {
        emit();
      }
    },
    /** Reconciles server revision after a 409 conflict without losing pending edits. */
    syncRevision: (revision: number) => {
      if (disposed || lockedExpired || !Number.isFinite(revision)) return;
      acknowledgedRevision = Math.max(
        acknowledgedRevision,
        sanitizeRevision(revision),
      );
      failedBatchMutationId = null;
      if (status === 'error') {
        lastErrorCode = null;
        status = pendingMap.size > 0 ? 'pending' : 'idle';
        emit();
      }
    },
    flushNow,
    getSnapshot,
    dispose: () => {
      disposed = true;
      clearDebounce();
    },
  };
}

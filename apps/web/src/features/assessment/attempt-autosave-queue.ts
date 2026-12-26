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
  readonly retryCount: number;
  readonly nextRetryDelayMs: number | null;
}

export interface AttemptAutosaveQueueOptions {
  readonly attemptId: string;
  readonly initialRevision: number;
  readonly debounceMs?: number;
  readonly autoRetry?: boolean;
  readonly retryBaseDelayMs?: number;
  readonly retryMaxDelayMs?: number;
  readonly retryBackoffFactor?: number;
  readonly getRetryJitterMs?: (baseDelayMs: number) => number;
  readonly sendBatch: (
    batch: AttemptAutosaveBatch,
  ) => Promise<AttemptAutosaveResult>;
  readonly createMutationId?: () => string;
  readonly onStatusChange?: (snapshot: AutosaveQueueSnapshot) => void;
}

const DEFAULT_DEBOUNCE_MS = 600;
const DEFAULT_RETRY_BASE_DELAY_MS = 1_000;
const DEFAULT_RETRY_MAX_DELAY_MS = 15_000;
const DEFAULT_RETRY_BACKOFF_FACTOR = 2;

export const RETRYABLE_AUTOSAVE_ERROR_CODE = 'NETWORK_ERROR';

export function isRetryableAutosaveErrorCode(
  errorCode: string | null | undefined,
): boolean {
  return errorCode === RETRYABLE_AUTOSAVE_ERROR_CODE;
}

function sanitizeDebounceMs(debounceMs: number | undefined): number {
  if (debounceMs === undefined || !Number.isFinite(debounceMs)) {
    return DEFAULT_DEBOUNCE_MS;
  }
  return Math.max(0, debounceMs);
}

function sanitizeDelayMs(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.round(value));
}

function sanitizeBackoffFactor(factor: number | undefined): number {
  if (factor === undefined || !Number.isFinite(factor)) {
    return DEFAULT_RETRY_BACKOFF_FACTOR;
  }
  return Math.max(1, factor);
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
 * Coalesces rapid edits per `attemptQuestionId`, retries transient failures
 * with bounded exponential backoff, and guarantees at most one batch request
 * is in-flight at any moment.
 */
export function createAttemptAutosaveQueue({
  attemptId,
  initialRevision,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  autoRetry = true,
  retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
  retryMaxDelayMs = DEFAULT_RETRY_MAX_DELAY_MS,
  retryBackoffFactor = DEFAULT_RETRY_BACKOFF_FACTOR,
  getRetryJitterMs = () => 0,
  sendBatch,
  createMutationId = defaultCreateMutationId,
  onStatusChange,
}: AttemptAutosaveQueueOptions) {
  const safeDebounceMs = sanitizeDebounceMs(debounceMs);
  const safeRetryBaseDelayMs = sanitizeDelayMs(
    retryBaseDelayMs,
    DEFAULT_RETRY_BASE_DELAY_MS,
  );
  const safeRetryMaxDelayMs = Math.max(
    safeRetryBaseDelayMs,
    sanitizeDelayMs(retryMaxDelayMs, DEFAULT_RETRY_MAX_DELAY_MS),
  );
  const safeRetryBackoffFactor = sanitizeBackoffFactor(retryBackoffFactor);
  const pendingMap = new Map<string, AttemptAnswerChange>();

  let acknowledgedRevision = sanitizeRevision(initialRevision);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let failedBatchMutationId: string | null = null;
  let status: AutosaveQueueStatus = 'idle';
  let lastServerNow: string | null = null;
  let lastErrorCode: string | null = null;
  let retryCount = 0;
  let nextRetryDelayMs: number | null = null;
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
    retryCount,
    nextRetryDelayMs,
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

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      globalThis.clearTimeout(retryTimer);
      retryTimer = null;
    }
    nextRetryDelayMs = null;
  };

  const computeRetryDelayMs = (attemptNumber: number): number => {
    const rawExponential =
      safeRetryBaseDelayMs === 0
        ? 0
        : safeRetryBaseDelayMs *
          safeRetryBackoffFactor ** Math.max(0, attemptNumber - 1);
    const exponential = Number.isFinite(rawExponential)
      ? Math.min(safeRetryMaxDelayMs, Math.round(rawExponential))
      : safeRetryMaxDelayMs;
    let rawJitter: number;
    try {
      rawJitter = getRetryJitterMs(exponential);
    } catch {
      rawJitter = 0;
    }
    const safeJitter =
      Number.isFinite(rawJitter) && rawJitter > 0 ? Math.round(rawJitter) : 0;
    return Math.min(safeRetryMaxDelayMs, exponential + safeJitter);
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

  const scheduleRetry = (delayMs: number) => {
    clearRetryTimer();
    if (
      !autoRetry ||
      disposed ||
      lockedExpired ||
      inFlight !== null ||
      pendingMap.size === 0
    ) {
      return;
    }
    nextRetryDelayMs = delayMs;
    retryTimer = globalThis.setTimeout(() => {
      retryTimer = null;
      nextRetryDelayMs = null;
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
    clearRetryTimer();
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

    let shouldScheduleRetryDelay: number | null = null;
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
          retryCount = 0;
          nextRetryDelayMs = null;
          status = pendingMap.size > 0 ? 'pending' : 'saved';
        } else if (result.status === 'expired') {
          acknowledgedRevision = Math.max(
            acknowledgedRevision,
            sanitizeRevision(result.revision),
          );
          lastServerNow = result.serverNow;
          lockedExpired = true;
          retryCount = 0;
          nextRetryDelayMs = null;
          pendingMap.clear();
          clearDebounce();
          clearRetryTimer();
          status = 'expired';
        } else if (result.status === 'conflict') {
          mergeFailedItems(items);
          failedBatchMutationId = null;
          lastErrorCode = result.code;
          retryCount = 0;
          nextRetryDelayMs = null;
          status = 'error';
        } else {
          const modifiedDuringInFlight = pendingMap.size > 0;
          mergeFailedItems(items);
          // Reuse mutationId only when the retried batch payload is identical.
          failedBatchMutationId = modifiedDuringInFlight ? null : mutationId;
          lastErrorCode = RETRYABLE_AUTOSAVE_ERROR_CODE;
          retryCount += 1;
          status = 'error';
          if (autoRetry && pendingMap.size > 0) {
            shouldScheduleRetryDelay = computeRetryDelayMs(retryCount);
          }
        }
      })
      .finally(() => {
        inFlight = null;
        if (!disposed) {
          if (shouldScheduleRetryDelay !== null && !lockedExpired) {
            scheduleRetry(shouldScheduleRetryDelay);
          }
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

  const flushIfRetryable = (): Promise<void> => {
    if (
      disposed ||
      lockedExpired ||
      inFlight !== null ||
      pendingMap.size === 0
    ) {
      return Promise.resolve();
    }
    const isRetryableState =
      status === 'pending' ||
      (status === 'error' && isRetryableAutosaveErrorCode(lastErrorCode));
    if (!isRetryableState) {
      return Promise.resolve();
    }
    return flushNow();
  };

  /**
   * Drains all in-flight and queued edits until the queue is clean, locked as
   * expired, or halted by an error. Retryable errors get one explicit flush
   * attempt on entry; non-retryable conflicts stop immediately.
   */
  const flushAll = async (): Promise<AutosaveQueueSnapshot> => {
    if (
      !disposed &&
      !lockedExpired &&
      inFlight === null &&
      pendingMap.size > 0 &&
      getSnapshot().status === 'error' &&
      isRetryableAutosaveErrorCode(lastErrorCode)
    ) {
      await flushNow();
      if (getSnapshot().status === 'error') {
        return getSnapshot();
      }
    }

    while (!disposed && !lockedExpired) {
      if (inFlight !== null) {
        await inFlight;
        if (getSnapshot().status === 'error') {
          break;
        }
        continue;
      }
      if (pendingMap.size === 0 || getSnapshot().status === 'error') {
        break;
      }
      await flushNow();
      if (getSnapshot().status === 'error') {
        break;
      }
    }
    return getSnapshot();
  };

  const notifyOnline = flushIfRetryable;
  const retryNow = flushIfRetryable;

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
      if (retryTimer !== null) {
        clearRetryTimer();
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
      const hadRetryState = retryCount > 0 || retryTimer !== null;
      clearRetryTimer();
      retryCount = 0;
      if (status === 'error') {
        lastErrorCode = null;
        status = pendingMap.size > 0 ? 'pending' : 'idle';
        emit();
      } else if (hadRetryState) {
        emit();
      }
    },
    /** Discards queued local edits and resets the queue to an authoritative server revision. */
    resetToServerState: (revision: number) => {
      if (disposed || !Number.isFinite(revision)) return;
      pendingMap.clear();
      failedBatchMutationId = null;
      clearDebounce();
      clearRetryTimer();
      acknowledgedRevision = sanitizeRevision(revision);
      retryCount = 0;
      lastErrorCode = null;
      if (!lockedExpired) {
        status = 'idle';
      }
      emit();
    },
    notifyOnline,
    retryNow,
    flushNow,
    flushAll,
    getSnapshot,
    dispose: () => {
      disposed = true;
      clearDebounce();
      clearRetryTimer();
    },
  };
}

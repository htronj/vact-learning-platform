import { useEffect, useRef, useState } from 'react';

export interface ComputeRemainingMsInput {
  readonly serverNow: string;
  readonly expiresAt: string | null;
  readonly elapsedMs: number;
}

export interface AttemptCountdownState {
  readonly remainingMs: number | null;
  readonly remainingSeconds: number | null;
  readonly formattedTime: string;
  readonly isTimed: boolean;
  readonly isExpired: boolean;
}

export interface UseAttemptCountdownOptions {
  readonly serverNow: string;
  readonly expiresAt: string | null;
  readonly tickMs?: number;
  /**
   * Monotonic clock source returning milliseconds.
   * Defaults to `performance.now()` so OS wall-clock changes cannot skew the timer.
   */
  readonly getMonotonicNow?: () => number;
}

export interface AttemptCountdownControllerOptions extends UseAttemptCountdownOptions {
  readonly onChange?: (state: AttemptCountdownState) => void;
}

const DEFAULT_TICK_MS = 250;
const MIN_TICK_MS = 50;

function sanitizeTickMs(tickMs: number | undefined): number {
  if (tickMs === undefined || !Number.isFinite(tickMs)) {
    return DEFAULT_TICK_MS;
  }
  return Math.max(MIN_TICK_MS, tickMs);
}

function defaultMonotonicNow(): number {
  if (
    typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
  ) {
    return performance.now();
  }
  return Date.now();
}

/**
 * Computes remaining milliseconds strictly from server timestamps and
 * monotonic elapsed time since response arrival. Returns `null` for untimed
 * attempts (`expiresAt === null`), and fails closed to `0` on invalid dates
 * or `+Infinity` elapsed time.
 */
export function computeRemainingMsFromServer({
  serverNow,
  expiresAt,
  elapsedMs,
}: ComputeRemainingMsInput): number | null {
  if (expiresAt === null) return null;
  const serverMs = Date.parse(serverNow);
  const expiryMs = Date.parse(expiresAt);
  if (!Number.isFinite(serverMs) || !Number.isFinite(expiryMs)) return 0;
  if (elapsedMs === Infinity) return 0;
  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return Math.max(0, expiryMs - serverMs - safeElapsed);
}

/**
 * Formats remaining milliseconds as `MM:SS` using ceiling seconds so `00:01`
 * stays visible until the exact expiry instant (`00:00`). Minutes >= 100
 * keep all digits (e.g. `150:00` for a full V-ACT mock exam).
 */
export function formatCountdownTime(remainingMs: number | null): string {
  if (remainingMs === null) return 'Không giới hạn';
  const safeMs = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function buildCountdownState(
  remainingMs: number | null,
): AttemptCountdownState {
  if (remainingMs === null) {
    return {
      remainingMs: null,
      remainingSeconds: null,
      formattedTime: formatCountdownTime(null),
      isTimed: false,
      isExpired: false,
    };
  }
  const safeMs = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0;
  return {
    remainingMs: safeMs,
    remainingSeconds: Math.ceil(safeMs / 1000),
    formattedTime: formatCountdownTime(safeMs),
    isTimed: true,
    isExpired: safeMs === 0,
  };
}

/**
 * Framework-agnostic server-anchored countdown controller using a monotonic
 * clock (`performance.now()` by default) plus a high-water mark so even the
 * `Date.now()` fallback can never jump remaining time upward.
 */
export function createAttemptCountdownController({
  serverNow,
  expiresAt,
  tickMs = DEFAULT_TICK_MS,
  getMonotonicNow = defaultMonotonicNow,
  onChange,
}: AttemptCountdownControllerOptions) {
  let currentServerNow = serverNow;
  let currentExpiresAt = expiresAt;
  let currentTickMs = sanitizeTickMs(tickMs);
  let anchorMonoMs = getMonotonicNow();
  let maxElapsedMs = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let started = false;
  let disposed = false;

  let currentState = buildCountdownState(
    computeRemainingMsFromServer({
      serverNow: currentServerNow,
      expiresAt: currentExpiresAt,
      elapsedMs: 0,
    }),
  );

  const emit = (next: AttemptCountdownState) => {
    currentState = next;
    onChange?.(next);
  };

  const stopTimer = () => {
    if (timer !== null) {
      globalThis.clearInterval(timer);
      timer = null;
    }
  };

  const tick = () => {
    if (disposed) return;
    const rawElapsed = getMonotonicNow() - anchorMonoMs;
    if (rawElapsed === Infinity) {
      maxElapsedMs = Infinity;
    } else if (Number.isFinite(rawElapsed) && rawElapsed > maxElapsedMs) {
      maxElapsedMs = rawElapsed;
    }
    const remainingMs = computeRemainingMsFromServer({
      serverNow: currentServerNow,
      expiresAt: currentExpiresAt,
      elapsedMs: maxElapsedMs,
    });
    // Stop before emitting so an onChange handler that calls reanchor()
    // can safely start a fresh interval without being cancelled here.
    if (remainingMs === 0) {
      stopTimer();
    }
    emit(buildCountdownState(remainingMs));
  };

  const startTimer = () => {
    stopTimer();
    if (
      disposed ||
      currentState.remainingMs === null ||
      currentState.remainingMs === 0
    ) {
      return;
    }
    timer = globalThis.setInterval(tick, currentTickMs);
  };

  return {
    getState: () => currentState,
    start: () => {
      if (disposed || started) return;
      started = true;
      anchorMonoMs = getMonotonicNow();
      maxElapsedMs = 0;
      startTimer();
    },
    tick,
    /** Updates polling interval without resetting the server time anchor. */
    setTickMs: (nextTickMs: number | undefined) => {
      if (disposed) return;
      const sanitized = sanitizeTickMs(nextTickMs);
      if (sanitized === currentTickMs) return;
      currentTickMs = sanitized;
      if (started) {
        startTimer();
      }
    },
    /** Re-anchors immediately to a new server response (e.g. after reload). */
    reanchor: (nextServerNow: string, nextExpiresAt: string | null) => {
      if (disposed) return;
      currentServerNow = nextServerNow;
      currentExpiresAt = nextExpiresAt;
      anchorMonoMs = getMonotonicNow();
      maxElapsedMs = 0;
      const nextState = buildCountdownState(
        computeRemainingMsFromServer({
          serverNow: currentServerNow,
          expiresAt: currentExpiresAt,
          elapsedMs: 0,
        }),
      );
      currentState = nextState;
      if (started) {
        startTimer();
      }
      onChange?.(nextState);
    },
    dispose: () => {
      disposed = true;
      stopTimer();
    },
  };
}

/**
 * Tracks remaining exam time anchored to the latest server response
 * (`serverNow` / `expiresAt`) using a monotonic clock so client system-clock
 * skew does not affect the countdown. Re-anchors automatically when
 * `serverNow` or `expiresAt` updates (e.g. on reload or API sync), and lets
 * `tickMs` change without resetting the elapsed countdown.
 */
export function useAttemptCountdown({
  serverNow,
  expiresAt,
  tickMs = DEFAULT_TICK_MS,
  getMonotonicNow = defaultMonotonicNow,
}: UseAttemptCountdownOptions): AttemptCountdownState {
  const clockRef = useRef(getMonotonicNow);
  const controllerRef = useRef<ReturnType<
    typeof createAttemptCountdownController
  > | null>(null);
  const anchorKeyRef = useRef<string>(`${serverNow}|${expiresAt ?? 'null'}`);
  const tickMsRef = useRef(tickMs);

  useEffect(() => {
    clockRef.current = getMonotonicNow;
  }, [getMonotonicNow]);

  useEffect(() => {
    tickMsRef.current = tickMs;
    controllerRef.current?.setTickMs(tickMs);
  }, [tickMs]);

  const anchorKey = `${serverNow}|${expiresAt ?? 'null'}`;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    state: AttemptCountdownState;
  }>(() => ({
    key: anchorKey,
    state: buildCountdownState(
      computeRemainingMsFromServer({
        serverNow,
        expiresAt,
        elapsedMs: 0,
      }),
    ),
  }));

  useEffect(() => {
    anchorKeyRef.current = anchorKey;
    const controller = createAttemptCountdownController({
      serverNow,
      expiresAt,
      tickMs: tickMsRef.current,
      getMonotonicNow: () => clockRef.current(),
      onChange: (next) => {
        setSnapshot({ key: anchorKeyRef.current, state: next });
      },
    });
    controllerRef.current = controller;
    const initial = controller.getState();
    setSnapshot((prev) =>
      prev.key === anchorKey && prev.state.remainingMs === initial.remainingMs
        ? prev
        : { key: anchorKey, state: initial },
    );
    controller.start();
    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [anchorKey, serverNow, expiresAt]);

  if (snapshot.key === anchorKey) {
    return snapshot.state;
  }
  return buildCountdownState(
    computeRemainingMsFromServer({
      serverNow,
      expiresAt,
      elapsedMs: 0,
    }),
  );
}

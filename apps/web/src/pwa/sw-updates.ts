import { useSyncExternalStore } from 'react';

export type WaitingWorkerLike = {
  postMessage(message: unknown): void;
};

export type UpdateRegistrationLike = {
  waiting: WaitingWorkerLike | null;
};

export type PwaUpdateSnapshot = {
  updateAvailable: boolean;
  updating: boolean;
  dismissed: boolean;
};

const SERVER_SNAPSHOT: PwaUpdateSnapshot = {
  updateAvailable: false,
  updating: false,
  dismissed: false,
};

let snapshot: PwaUpdateSnapshot = { ...SERVER_SNAPSHOT };
let activeRegistration: UpdateRegistrationLike | null = null;
let lastReportedWorker: WaitingWorkerLike | null = null;
const listeners = new Set<() => void>();

function emit(next: PwaUpdateSnapshot) {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePwaUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPwaUpdateSnapshot(): PwaUpdateSnapshot {
  return snapshot;
}

export function reportPwaUpdateAvailable(
  registration: UpdateRegistrationLike,
): void {
  if (snapshot.updating) return;
  activeRegistration = registration;
  const waitingWorker = registration.waiting;
  const isNewWorker =
    waitingWorker !== null && waitingWorker !== lastReportedWorker;

  if (waitingWorker !== null) {
    lastReportedWorker = waitingWorker;
  }

  emit({
    updateAvailable: true,
    updating: false,
    dismissed: isNewWorker ? false : snapshot.dismissed,
  });
}

export function dismissPwaUpdate(): void {
  if (!snapshot.updateAvailable || snapshot.updating) return;
  emit({ ...snapshot, dismissed: true });
}

export function applyPwaUpdate(
  options: {
    serviceWorker?: Pick<
      EventTarget,
      'addEventListener' | 'removeEventListener'
    > | null;
    reload?: () => void;
    fallbackDelayMs?: number;
  } = {},
): void {
  if (snapshot.updating) return;

  const reload =
    options.reload ??
    (() => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    });
  const serviceWorker =
    options.serviceWorker !== undefined
      ? options.serviceWorker
      : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
        : null;
  const fallbackDelayMs = options.fallbackDelayMs ?? 3000;

  emit({ ...snapshot, updating: true });

  let reloaded = false;
  let fallbackTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const handleControllerChange = () => {
    reloadOnce();
  };

  function reloadOnce() {
    if (reloaded) return;
    reloaded = true;
    if (fallbackTimer !== null) {
      globalThis.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    serviceWorker?.removeEventListener(
      'controllerchange',
      handleControllerChange,
    );
    reload();
  }

  const waiting = activeRegistration?.waiting;
  if (!waiting) {
    reloadOnce();
    return;
  }

  serviceWorker?.addEventListener('controllerchange', handleControllerChange);
  fallbackTimer = globalThis.setTimeout(reloadOnce, fallbackDelayMs);

  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    reloadOnce();
  }
}

export function usePwaUpdate(): PwaUpdateSnapshot {
  return useSyncExternalStore(
    subscribePwaUpdate,
    getPwaUpdateSnapshot,
    () => SERVER_SNAPSHOT,
  );
}

export function resetPwaUpdateStateForTest(): void {
  activeRegistration = null;
  lastReportedWorker = null;
  emit({ ...SERVER_SNAPSHOT });
}

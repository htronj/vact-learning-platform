import { useCallback, useEffect, useState } from 'react';

export function readInitialOnlineStatus(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export async function probeConnectivity(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5000,
): Promise<boolean> {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer =
    controller && typeof globalThis.setTimeout === 'function'
      ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
      : undefined;

  try {
    const response = await fetchImpl('/api/health', {
      method: 'GET',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) {
      globalThis.clearTimeout(timer);
    }
  }
}

export type NetworkStatusState = {
  online: boolean;
  justReconnected: boolean;
  checking: boolean;
  checkFailed: boolean;
  checkConnection: () => Promise<void>;
  dismissReconnected: () => void;
};

export function useNetworkStatus(options?: {
  initialOnline?: boolean;
}): NetworkStatusState {
  const [online, setOnline] = useState<boolean>(
    () => options?.initialOnline ?? readInitialOnlineStatus(),
  );
  const [justReconnected, setJustReconnected] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function handleOffline() {
      setOnline(false);
      setJustReconnected(false);
      setCheckFailed(false);
    }

    function handleOnline() {
      setOnline(true);
      setCheckFailed(false);
      setJustReconnected(true);
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!justReconnected || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      setJustReconnected(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [justReconnected]);

  const checkConnection = useCallback(async () => {
    setChecking(true);
    setCheckFailed(false);
    const reachable = await probeConnectivity();
    setChecking(false);
    if (reachable) {
      setOnline(true);
      setJustReconnected(true);
    } else {
      setOnline(false);
      setCheckFailed(true);
    }
  }, []);

  const dismissReconnected = useCallback(() => {
    setJustReconnected(false);
  }, []);

  return {
    online,
    justReconnected,
    checking,
    checkFailed,
    checkConnection,
    dismissReconnected,
  };
}

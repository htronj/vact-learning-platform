const UPDATE_CHECK_COOLDOWN_MS = 30 * 60 * 1000;

export type ServiceWorkerContainerLike = {
  readonly controller: unknown;
  register(
    scriptURL: string,
    options?: RegistrationOptions,
  ): Promise<ServiceWorkerRegistration>;
};

export type ServiceWorkerRegistrationResult = {
  registration: ServiceWorkerRegistration | null;
  dispose: () => void;
};

export async function registerServiceWorker(
  options: {
    enabled?: boolean;
    swUrl?: string;
    onUpdateAvailable?: (registration: ServiceWorkerRegistration) => void;
    container?: ServiceWorkerContainerLike;
    checkCooldownMs?: number;
  } = {},
): Promise<ServiceWorkerRegistrationResult> {
  const {
    enabled = import.meta.env.PROD,
    swUrl = '/sw.js',
    onUpdateAvailable,
    checkCooldownMs = UPDATE_CHECK_COOLDOWN_MS,
  } = options;

  const container =
    options.container ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : undefined);

  if (!enabled || !container) {
    return { registration: null, dispose: () => {} };
  }

  try {
    const registration = await container.register(swUrl, {
      scope: '/',
      updateViaCache: 'none',
    });

    const notifyWaiting = () => {
      if (registration.waiting && container.controller) {
        onUpdateAvailable?.(registration);
      }
    };

    notifyWaiting();

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && container.controller) {
          onUpdateAvailable?.(registration);
        }
      });
    });

    let lastCheckedAt = Date.now();
    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      const now = Date.now();
      if (now - lastCheckedAt < checkCooldownMs) return;
      lastCheckedAt = now;
      void registration.update().catch(() => {
        // Ignore transient network errors when checking for an update.
      });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return {
      registration,
      dispose: () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener(
            'visibilitychange',
            handleVisibilityChange,
          );
        }
      },
    };
  } catch {
    // Service worker registration is progressive enhancement; never block the app.
    return { registration: null, dispose: () => {} };
  }
}

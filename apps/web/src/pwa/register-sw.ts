export type ServiceWorkerRegistrationResult = {
  registration: ServiceWorkerRegistration | null;
};

export async function registerServiceWorker(
  options: {
    enabled?: boolean;
    swUrl?: string;
    onUpdateAvailable?: (registration: ServiceWorkerRegistration) => void;
  } = {},
): Promise<ServiceWorkerRegistrationResult> {
  const {
    enabled = import.meta.env.PROD,
    swUrl = '/sw.js',
    onUpdateAvailable,
  } = options;

  if (
    !enabled ||
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return { registration: null };
  }

  try {
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: '/',
      updateViaCache: 'none',
    });

    const notifyWaiting = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        onUpdateAvailable?.(registration);
      }
    };

    notifyWaiting();

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (
          installing.state === 'installed' &&
          navigator.serviceWorker.controller
        ) {
          onUpdateAvailable?.(registration);
        }
      });
    });

    return { registration };
  } catch {
    // Service worker registration is progressive enhancement; never block the app.
    return { registration: null };
  }
}

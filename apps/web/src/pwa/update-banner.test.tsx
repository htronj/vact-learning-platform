import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  registerServiceWorker,
  type ServiceWorkerContainerLike,
} from './register-sw';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  getPwaUpdateSnapshot,
  reportPwaUpdateAvailable,
  resetPwaUpdateStateForTest,
} from './sw-updates';
import { PwaUpdateBanner } from './update-banner';

describe('PWA version update prompt (T084.4)', () => {
  beforeEach(() => {
    resetPwaUpdateStateForTest();
  });

  it('renders nothing when no update is available', () => {
    const html = renderToStaticMarkup(<PwaUpdateBanner visible={false} />);
    expect(html).toBe('');
  });

  it('renders a clear Vietnamese update prompt with reload and defer actions', () => {
    const html = renderToStaticMarkup(
      <PwaUpdateBanner
        visible={true}
        onUpdate={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(html).toContain('data-pwa-update-banner="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('Có phiên bản V-ACT mới');
    expect(html).toContain('Cập nhật và tải lại');
    expect(html).toContain('Để sau');
    expect(html).toContain('class="button primary"');
  });

  it('uses non-intrusive exam-safe guidance in Focus Mode and disables actions while updating', () => {
    const examHtml = renderToStaticMarkup(
      <PwaUpdateBanner
        visible={true}
        focusMode={true}
        onUpdate={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(examHtml).toContain('hoàn thành bài thi hiện tại');
    expect(examHtml).not.toContain('class="button primary"');

    const updatingHtml = renderToStaticMarkup(
      <PwaUpdateBanner
        visible={true}
        updating={true}
        onUpdate={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(updatingHtml).toContain('Đang cập nhật…');
    expect(updatingHtml).toContain('disabled=""');
  });

  it('sends SKIP_WAITING and reloads exactly once on controllerchange', () => {
    const postMessage = vi.fn();
    const reload = vi.fn();
    const swEvents = new EventTarget();
    const firstWorker = { postMessage };
    const secondWorker = { postMessage };

    reportPwaUpdateAvailable({ waiting: firstWorker });
    expect(getPwaUpdateSnapshot()).toEqual({
      updateAvailable: true,
      updating: false,
      dismissed: false,
    });

    dismissPwaUpdate();
    expect(getPwaUpdateSnapshot().dismissed).toBe(true);

    // Same waiting worker stays dismissed; a brand new waiting worker re-prompts.
    reportPwaUpdateAvailable({ waiting: firstWorker });
    expect(getPwaUpdateSnapshot().dismissed).toBe(true);

    reportPwaUpdateAvailable({ waiting: secondWorker });
    expect(getPwaUpdateSnapshot().dismissed).toBe(false);

    applyPwaUpdate({
      serviceWorker: swEvents,
      reload,
      fallbackDelayMs: 5000,
    });

    expect(getPwaUpdateSnapshot().updating).toBe(true);
    // Repeated update notifications while applying must not clear updating state.
    reportPwaUpdateAvailable({ waiting: { postMessage } });
    expect(getPwaUpdateSnapshot().updating).toBe(true);

    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    swEvents.dispatchEvent(new Event('controllerchange'));
    swEvents.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads via fallback timer when controllerchange does not fire or when postMessage throws', () => {
    vi.useFakeTimers();
    try {
      const reload = vi.fn();
      const swEvents = new EventTarget();
      reportPwaUpdateAvailable({ waiting: { postMessage: vi.fn() } });

      applyPwaUpdate({
        serviceWorker: swEvents,
        reload,
        fallbackDelayMs: 1200,
      });
      expect(reload).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1200);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }

    resetPwaUpdateStateForTest();
    const reloadAfterThrow = vi.fn();
    reportPwaUpdateAvailable({
      waiting: {
        postMessage() {
          throw new Error('detached worker');
        },
      },
    });
    applyPwaUpdate({ serviceWorker: null, reload: reloadAfterThrow });
    expect(reloadAfterThrow).toHaveBeenCalledTimes(1);
  });

  it('falls back to reload safely when no waiting worker remains', () => {
    const reload = vi.fn();
    reportPwaUpdateAvailable({ waiting: null });

    applyPwaUpdate({ serviceWorker: null, reload });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('notifies immediately when registration.waiting already exists under an active controller', async () => {
    const notify = vi.fn();
    const fakeRegistration = {
      waiting: { postMessage: vi.fn() } as unknown,
      installing: null,
      update: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    } as unknown as ServiceWorkerRegistration;

    const container: ServiceWorkerContainerLike = {
      controller: { state: 'activated' },
      register: vi.fn().mockResolvedValue(fakeRegistration),
    };

    const result = await registerServiceWorker({
      enabled: true,
      container,
      onUpdateAvailable: notify,
    });
    expect(notify).toHaveBeenCalledWith(fakeRegistration);
    result.dispose();
  });

  it('notifies onUpdateAvailable only when an active controller already exists', async () => {
    const updateListeners = new Map<string, () => void>();
    const installingListeners = new Map<string, () => void>();

    const installingWorker = {
      state: 'installing',
      addEventListener(type: string, fn: () => void) {
        installingListeners.set(type, fn);
      },
    };

    const fakeRegistration = {
      waiting: null as unknown,
      installing: installingWorker as unknown,
      update: vi.fn().mockResolvedValue(undefined),
      addEventListener(type: string, fn: () => void) {
        updateListeners.set(type, fn);
      },
    } as unknown as ServiceWorkerRegistration;

    // First-time install (controller === null) must NOT show an update banner.
    const firstInstallNotify = vi.fn();
    const firstContainer: ServiceWorkerContainerLike = {
      controller: null,
      register: vi.fn().mockResolvedValue(fakeRegistration),
    };
    await registerServiceWorker({
      enabled: true,
      container: firstContainer,
      onUpdateAvailable: firstInstallNotify,
    });
    updateListeners.get('updatefound')?.();
    installingWorker.state = 'installed';
    installingListeners.get('statechange')?.();
    expect(firstInstallNotify).not.toHaveBeenCalled();

    // Subsequent deploy (controller !== null) MUST notify onUpdateAvailable.
    const upgradeNotify = vi.fn();
    const upgradeContainer: ServiceWorkerContainerLike = {
      controller: { state: 'activated' },
      register: vi.fn().mockResolvedValue(fakeRegistration),
    };
    installingWorker.state = 'installing';
    await registerServiceWorker({
      enabled: true,
      container: upgradeContainer,
      onUpdateAvailable: upgradeNotify,
    });
    updateListeners.get('updatefound')?.();
    installingWorker.state = 'installed';
    installingListeners.get('statechange')?.();
    expect(upgradeNotify).toHaveBeenCalledWith(fakeRegistration);
  });
});

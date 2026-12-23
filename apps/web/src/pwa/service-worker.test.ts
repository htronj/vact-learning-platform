import { describe, expect, it, vi } from 'vitest';
import {
  classifyPwaRequest,
  isCacheablePublicResponse,
  PWA_CACHE_PREFIX,
} from './cache-policy';
import {
  renderServiceWorkerSource,
  sanitizePrecacheAssets,
} from './sw-template';

const ORIGIN = 'https://vact.example.com';

class FakeResponse {
  readonly status: number;
  readonly type: string;
  readonly headers: Headers;
  readonly bodyText: string;

  constructor(
    bodyText = '',
    init: { status?: number; type?: string; headers?: Record<string, string> } = {},
  ) {
    this.bodyText = bodyText;
    this.status = init.status ?? 200;
    this.type = init.type ?? 'basic';
    this.headers = new Headers(init.headers);
  }

  clone(): FakeResponse {
    const headers: Record<string, string> = {};
    this.headers.forEach((value, key) => {
      headers[key] = value;
    });
    return new FakeResponse(this.bodyText, {
      status: this.status,
      type: this.type,
      headers,
    });
  }
}

class FakeRequest {
  readonly url: string;
  readonly method: string;
  readonly mode: string;
  readonly headers: Headers;

  constructor(
    input: string,
    init: { method?: string; mode?: string; headers?: Record<string, string> } = {},
  ) {
    this.url = new URL(input, ORIGIN).toString();
    this.method = (init.method ?? 'GET').toUpperCase();
    this.mode = init.mode ?? 'cors';
    this.headers = new Headers(init.headers);
  }
}

function createFakeCacheStorage() {
  const store = new Map<string, Map<string, FakeResponse>>();

  const caches = {
    async open(name: string) {
      let bucket = store.get(name);
      if (!bucket) {
        bucket = new Map();
        store.set(name, bucket);
      }
      return {
        async put(req: string | FakeRequest, res: FakeResponse) {
          const key = typeof req === 'string' ? new URL(req, ORIGIN).toString() : req.url;
          bucket.set(key, res);
        },
        async match(req: string | FakeRequest) {
          const key = typeof req === 'string' ? new URL(req, ORIGIN).toString() : req.url;
          return bucket.get(key);
        },
      };
    },
    async keys() {
      return Array.from(store.keys());
    },
    async delete(name: string) {
      return store.delete(name);
    },
  };

  return { caches, store };
}

function loadServiceWorker(
  source: string,
  fetchImpl: (req: FakeRequest) => Promise<FakeResponse>,
) {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const { caches, store } = createFakeCacheStorage();
  const skipWaiting = vi.fn();
  const claim = vi.fn().mockResolvedValue(undefined);

  const swSelf = {
    location: { origin: ORIGIN },
    skipWaiting,
    clients: { claim },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
  };

  const evaluate = new Function(
    'self',
    'caches',
    'fetch',
    'Request',
    'Response',
    source,
  );
  evaluate(swSelf, caches, fetchImpl, FakeRequest, FakeResponse);

  async function dispatchLifecycle(type: 'install' | 'activate') {
    const waits: Promise<unknown>[] = [];
    for (const handler of listeners.get(type) ?? []) {
      handler({
        waitUntil(promise: Promise<unknown>) {
          waits.push(promise);
        },
      });
    }
    await Promise.all(waits);
  }

  async function dispatchFetch(request: FakeRequest) {
    let responded = false;
    let responsePromise: Promise<FakeResponse> | undefined;
    for (const handler of listeners.get('fetch') ?? []) {
      handler({
        request,
        respondWith(promise: Promise<FakeResponse>) {
          responded = true;
          responsePromise = promise;
        },
      });
    }
    return {
      responded,
      response: responsePromise ? await responsePromise : undefined,
    };
  }

  function dispatchMessage(data: unknown) {
    for (const handler of listeners.get('message') ?? []) {
      handler({ data });
    }
  }

  return {
    store,
    skipWaiting,
    claim,
    dispatchLifecycle,
    dispatchFetch,
    dispatchMessage,
  };
}

describe('PWA public-only cache policy (T084.2)', () => {
  it('allows only fingerprinted public UI assets, allowlisted public icons, and SPA shell navigation', () => {
    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/assets/index-Ds9LmoSx.js`,
        method: 'GET',
        origin: ORIGIN,
      }),
    ).toBe('fingerprinted-asset');

    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/assets/index-CBLPYD5_.css`,
        method: 'GET',
        origin: ORIGIN,
      }),
    ).toBe('fingerprinted-asset');

    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/assets/KaTeX_Main-Regular-B22Nviop.woff2`,
        method: 'GET',
        origin: ORIGIN,
      }),
    ).toBe('fingerprinted-asset');

    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/manifest.webmanifest`,
        method: 'GET',
        origin: ORIGIN,
      }),
    ).toBe('public-static');

    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/icons/vact-icon-192.png`,
        method: 'GET',
        origin: ORIGIN,
      }),
    ).toBe('public-static');

    expect(
      classifyPwaRequest({
        url: `${ORIGIN}/learn/math`,
        method: 'GET',
        mode: 'navigate',
        origin: ORIGIN,
      }),
    ).toBe('navigation-shell');
  });

  it('forces API, answers, reports, private storage, auth callbacks, query strings, and authenticated requests to network-only', () => {
    const alwaysNetwork = [
      { url: `${ORIGIN}/api/health`, method: 'GET' },
      { url: `${ORIGIN}/api/v1/attempts/att-1/answers`, method: 'GET' },
      { url: `${ORIGIN}/api/v1/reports/export`, method: 'GET' },
      { url: `${ORIGIN}/api/v1/resources/res-1/signed-url`, method: 'GET' },
      { url: `${ORIGIN}/auth/callback?code=pkce-123`, method: 'GET', mode: 'navigate' },
      { url: `${ORIGIN}/reports/class-summary.xlsx`, method: 'GET' },
      { url: `${ORIGIN}/private/answer-key.json`, method: 'GET' },
      { url: `${ORIGIN}/assets/unhashed.js`, method: 'GET' },
      { url: `${ORIGIN}/assets/index-Ds9LmoSx.js?token=secret`, method: 'GET' },
      { url: `${ORIGIN}/assets/index-Ds9LmoSx.js`, method: 'POST' },
      {
        url: `${ORIGIN}/assets/index-Ds9LmoSx.js`,
        method: 'GET',
        hasAuthorizationHeader: true,
      },
      {
        url: 'https://project.supabase.co/storage/v1/object/sign/question-images/q1.png?token=abc',
        method: 'GET',
      },
      { url: `${ORIGIN}/pdfjs/wasm/openjpeg.wasm`, method: 'GET' },
    ];

    for (const req of alwaysNetwork) {
      expect(classifyPwaRequest({ ...req, origin: ORIGIN })).toBe('network-only');
    }
  });

  it('rejects private, no-store, non-200, non-basic, cookie-setting, and auth-varied responses from Cache Storage', () => {
    expect(
      isCacheablePublicResponse(
        new FakeResponse('ok', {
          status: 200,
          type: 'basic',
          headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
        }),
      ),
    ).toBe(true);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('secret', {
          status: 200,
          type: 'basic',
          headers: { 'Cache-Control': 'no-store' },
        }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('private', {
          status: 200,
          type: 'basic',
          headers: { 'Cache-Control': 'private, max-age=60' },
        }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('cookie', {
          status: 200,
          type: 'basic',
          headers: { 'Set-Cookie': 'session=abc' },
        }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('varied', {
          status: 200,
          type: 'basic',
          headers: { Vary: 'Authorization' },
        }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('opaque', { status: 200, type: 'opaque' }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('shell', {
          status: 200,
          type: 'basic',
          headers: { 'Cache-Control': 'no-cache' },
        }),
        { allowNoCache: true },
      ),
    ).toBe(true);

    expect(
      isCacheablePublicResponse(
        new FakeResponse('shell', {
          status: 200,
          type: 'basic',
          headers: { 'Cache-Control': 'no-cache' },
        }),
      ),
    ).toBe(false);

    expect(
      isCacheablePublicResponse(new FakeResponse('err', { status: 404 })),
    ).toBe(false);
  });

  it('filters precache assets so only fingerprinted public UI assets enter the generated service worker', () => {
    const assets = sanitizePrecacheAssets([
      '/assets/index-Ds9LmoSx.js',
      '/assets/index-CBLPYD5_.css',
      '/api/v1/subjects',
      '/private/answers.json',
      '/assets/unhashed.js',
    ]);

    expect(assets).toContain('/index.html');
    expect(assets).toContain('/manifest.webmanifest');
    expect(assets).toContain('/assets/index-Ds9LmoSx.js');
    expect(assets).toContain('/assets/index-CBLPYD5_.css');
    expect(assets).not.toContain('/api/v1/subjects');
    expect(assets).not.toContain('/private/answers.json');
    expect(assets).not.toContain('/assets/unhashed.js');
  });
});

describe('Generated Service Worker runtime behavior (T084.2)', () => {
  it('caches only public UI assets, bypasses API/answers/private requests completely, and cleans stale caches', async () => {
    const source = renderServiceWorkerSource({
      cacheVersion: 'abc123def456',
      precacheAssets: ['/assets/index-Ds9LmoSx.js', '/assets/index-CBLPYD5_.css'],
    });

    const fetchMock = vi.fn(async (req: FakeRequest) => {
      if (req.url.includes('no-store-asset')) {
        return new FakeResponse('sensitive', {
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      return new FakeResponse(`body:${req.url}`, {
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      });
    });

    const sw = loadServiceWorker(source, fetchMock);
    // Seed a stale cache from an earlier deploy.
    sw.store.set(`${PWA_CACHE_PREFIX}oldversion00`, new Map());

    await sw.dispatchLifecycle('install');
    await sw.dispatchLifecycle('activate');

    expect(sw.store.has(`${PWA_CACHE_PREFIX}oldversion00`)).toBe(false);
    expect(sw.claim).toHaveBeenCalledTimes(1);

    const activeCache = sw.store.get(`${PWA_CACHE_PREFIX}abc123def456`);
    expect(activeCache).toBeDefined();
    expect(Array.from(activeCache!.keys())).toEqual([
      `${ORIGIN}/assets/index-CBLPYD5_.css`,
      `${ORIGIN}/assets/index-Ds9LmoSx.js`,
      `${ORIGIN}/icons/vact-icon-192.png`,
      `${ORIGIN}/icons/vact-icon.svg`,
      `${ORIGIN}/index.html`,
      `${ORIGIN}/manifest.webmanifest`,
    ]);

    // API, answers, reports, and signed URLs must bypass SW completely (never respondWith, never cache).
    const bypassed = [
      new FakeRequest(`${ORIGIN}/api/v1/attempts/1/answers`),
      new FakeRequest(`${ORIGIN}/api/v1/reports/export`),
      new FakeRequest(`${ORIGIN}/auth/callback?code=123`, { mode: 'navigate' }),
      new FakeRequest(
        'https://storage.supabase.co/storage/v1/object/sign/lessons/doc.pdf?token=xyz',
      ),
      new FakeRequest(`${ORIGIN}/assets/authenticated-chunk-AB12CD34.js`, {
        headers: { Authorization: 'Bearer user-jwt' },
      }),
    ];

    for (const req of bypassed) {
      const result = await sw.dispatchFetch(req);
      expect(result.responded).toBe(false);
      expect(activeCache!.has(req.url)).toBe(false);
    }

    // Even when a public asset URL is already precached, a request carrying Authorization bypasses SW.
    const authedPrecached = await sw.dispatchFetch(
      new FakeRequest(`${ORIGIN}/assets/index-Ds9LmoSx.js`, {
        headers: { Authorization: 'Bearer user-jwt' },
      }),
    );
    expect(authedPrecached.responded).toBe(false);

    // Fingerprinted asset is served from cache on second hit and skipped if response is no-store.
    const chunkReq = new FakeRequest(`${ORIGIN}/assets/exam-page-CJXDPf5n.js`);
    const chunkFirst = await sw.dispatchFetch(chunkReq);
    expect(chunkFirst.responded).toBe(true);
    expect(activeCache!.has(chunkReq.url)).toBe(true);

    const noStoreReq = new FakeRequest(
      `${ORIGIN}/assets/no-store-asset-AB12CD34.js`,
    );
    await sw.dispatchFetch(noStoreReq);
    expect(activeCache!.has(noStoreReq.url)).toBe(false);

    // Offline navigation falls back to public /index.html without caching private route URLs.
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const navResult = await sw.dispatchFetch(
      new FakeRequest(`${ORIGIN}/exam/attempt-99`, { mode: 'navigate' }),
    );
    expect(navResult.responded).toBe(true);
    expect(navResult.response?.bodyText).toBe(`body:${ORIGIN}/index.html`);
    expect(activeCache!.has(`${ORIGIN}/exam/attempt-99`)).toBe(false);

    // SKIP_WAITING message prepares T084.4 update activation.
    sw.dispatchMessage({ type: 'SKIP_WAITING' });
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1);
  });
});

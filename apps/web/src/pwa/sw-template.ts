import {
  DENIED_PATH_PREFIXES,
  FINGERPRINTED_ASSET_PATTERN,
  PUBLIC_SHELL_URL,
  PUBLIC_STATIC_PATHS,
  PWA_CACHE_PREFIX,
} from './cache-policy';

export type RenderServiceWorkerOptions = {
  cacheVersion: string;
  precacheAssets: readonly string[];
};

const CORE_PRECACHE_STATIC: readonly string[] = [
  PUBLIC_SHELL_URL,
  '/manifest.webmanifest',
  '/icons/vact-icon.svg',
  '/icons/vact-icon-192.png',
];

export function sanitizePrecacheAssets(assets: readonly string[]): string[] {
  const unique = new Set<string>(CORE_PRECACHE_STATIC);

  for (const raw of assets) {
    const normalized = raw.startsWith('/') ? raw : `/${raw}`;
    if (FINGERPRINTED_ASSET_PATTERN.test(normalized)) {
      unique.add(normalized);
    }
  }

  return Array.from(unique).sort();
}

export function renderServiceWorkerSource({
  cacheVersion,
  precacheAssets,
}: RenderServiceWorkerOptions): string {
  const safeVersion = cacheVersion.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'dev';
  const cacheName = `${PWA_CACHE_PREFIX}${safeVersion}`;
  const precacheList = sanitizePrecacheAssets(precacheAssets);

  return `/* V-ACT public UI Service Worker (T084.2).
 * Only public fingerprinted UI assets and the static public app shell may enter Cache Storage.
 * API calls, auth callbacks, private resources, answers, and reports always bypass cache.
 */
const CACHE_PREFIX = ${JSON.stringify(PWA_CACHE_PREFIX)};
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PUBLIC_SHELL_URL = ${JSON.stringify(PUBLIC_SHELL_URL)};
const PRECACHE_URLS = ${JSON.stringify(precacheList)};
const PUBLIC_STATIC_PATHS = new Set(${JSON.stringify([...PUBLIC_STATIC_PATHS])});
const DENIED_PATH_PREFIXES = ${JSON.stringify([...DENIED_PATH_PREFIXES])};
const FINGERPRINTED_ASSET_PATTERN = ${FINGERPRINTED_ASSET_PATTERN.toString()};
const UNSAFE_PATH_PATTERN = /(?:^|\\/)\\.\\.(?:\\/|$)|\\/\\/|%2e|%2f|%5c|\\\\/i;
const FORBIDDEN_STORE_PATTERN = /\\b(?:no-store|private)\\b/i;
const NO_CACHE_DIRECTIVE_PATTERN = /\\bno-cache\\b/i;
const SENSITIVE_VARY_PATTERN = /(?:^|,)\\s*(?:\\*|authorization|cookie)\\s*(?:,|$)/i;

function hasDeniedPrefix(pathname) {
  const lower = pathname.toLowerCase();
  return DENIED_PATH_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(prefix + '/'),
  );
}

function classifyRequest(request) {
  if (request.method !== 'GET') return 'network-only';
  if (request.headers && request.headers.has('authorization')) {
    return 'network-only';
  }

  let parsed;
  try {
    parsed = new URL(request.url, self.location.origin);
  } catch {
    return 'network-only';
  }

  if (parsed.origin !== self.location.origin) return 'network-only';
  if (UNSAFE_PATH_PATTERN.test(parsed.pathname)) return 'network-only';
  if (hasDeniedPrefix(parsed.pathname)) return 'network-only';

  if (request.mode === 'navigate') {
    return 'navigation-shell';
  }

  if (parsed.search !== '') return 'network-only';
  if (PUBLIC_STATIC_PATHS.has(parsed.pathname)) return 'public-static';
  if (FINGERPRINTED_ASSET_PATTERN.test(parsed.pathname)) {
    return 'fingerprinted-asset';
  }

  return 'network-only';
}

function isCacheablePublicResponse(response, allowNoCache) {
  if (!response || response.status !== 200) return false;
  if (response.type !== 'basic') return false;
  if (response.headers && response.headers.has('set-cookie')) return false;

  const cacheControl = response.headers ? response.headers.get('cache-control') : null;
  if (cacheControl) {
    if (FORBIDDEN_STORE_PATTERN.test(cacheControl)) {
      return false;
    }
    if (!allowNoCache && NO_CACHE_DIRECTIVE_PATTERN.test(cacheControl)) {
      return false;
    }
  }

  const vary = response.headers ? response.headers.get('vary') : null;
  if (vary && SENSITIVE_VARY_PATTERN.test(vary)) {
    return false;
  }

  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const url of PRECACHE_URLS) {
        try {
          const response = await fetch(new Request(url, { cache: 'reload' }));
          const allowNoCache = !FINGERPRINTED_ASSET_PATTERN.test(url);
          if (isCacheablePublicResponse(response, allowNoCache)) {
            await cache.put(url, response.clone());
          }
        } catch {
          // Ignore individual transient precache failures during install.
        }
      }
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function handleFingerprintedAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheablePublicResponse(response, false)) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function handlePublicStatic(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheablePublicResponse(response, true)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw new Error('Public static asset unavailable offline');
  }
}

const OFFLINE_FALLBACK_HTML =
  '<!doctype html><html lang="vi"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>V-ACT · Mất kết nối mạng</title><style>:root{color-scheme:light dark;font-family:system-ui,-apple-system,sans-serif}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:20px;background:#f6f8fb;color:#0f172a}main{max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;display:grid;gap:12px}h1{margin:0;font-size:1.25rem}p{margin:0;line-height:1.55;color:#475569}button{min-height:44px;padding:10px 16px;border:0;border-radius:10px;background:#1d4ed8;color:#fff;font:600 14px inherit;cursor:pointer}@media(prefers-color-scheme:dark){body{background:#0b1120;color:#f1f5f9}main{background:#111b2e;border-color:#27354e}p{color:#a4b3c8}button{background:#93c5fd;color:#0b1120}}</style></head><body><main><h1>V-ACT · Đang mất kết nối mạng</h1><p>Không thể tải trang lúc này. Dữ liệu học tập, đề thi và tài liệu riêng tư không lưu trong bộ nhớ đệm để bảo mật.</p><button type="button" onclick="location.reload()">Thử tải lại</button></main></body></html>';

async function handleNavigationShell(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const shell = await cache.match(PUBLIC_SHELL_URL);
    if (shell) return shell;
    return new Response(OFFLINE_FALLBACK_HTML, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const policy = classifyRequest(event.request);
  if (policy === 'network-only') {
    // Let the browser handle API, private files, answers, and reports directly over the network.
    return;
  }

  if (policy === 'fingerprinted-asset') {
    event.respondWith(handleFingerprintedAsset(event.request));
    return;
  }

  if (policy === 'public-static') {
    event.respondWith(handlePublicStatic(event.request));
    return;
  }

  if (policy === 'navigation-shell') {
    event.respondWith(handleNavigationShell(event.request));
  }
});
`;
}

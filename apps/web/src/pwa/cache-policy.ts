export const PWA_CACHE_PREFIX = 'vact-public-ui-';
export const PUBLIC_SHELL_URL = '/index.html';

export const PUBLIC_STATIC_PATHS = [
  '/manifest.webmanifest',
  '/icons/vact-icon.svg',
  '/icons/vact-icon-192.png',
  '/icons/vact-icon-512.png',
  '/icons/vact-icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/vact-score-trend.svg',
] as const;

export const DENIED_PATH_PREFIXES = [
  '/api',
  '/auth',
  '/storage',
  '/reports',
  '/exports',
  '/private',
] as const;

// Vite emits hashed public UI assets under /assets/<name>-<hash>.<ext>.
export const FINGERPRINTED_ASSET_PATTERN =
  /^\/assets\/[A-Za-z0-9._-]+-[A-Za-z0-9_-]{8,}\.(?:js|mjs|css|woff2?|ttf|svg|png|webp|jpg|jpeg|ico)$/;

const UNSAFE_PATH_PATTERN = /(?:^|\/)\.\.(?:\/|$)|\/\/|%2e|%2f|%5c|\\/i;
const FORBIDDEN_STORE_PATTERN = /\b(?:no-store|private)\b/i;
const NO_CACHE_DIRECTIVE_PATTERN = /\bno-cache\b/i;
const SENSITIVE_VARY_PATTERN = /(?:^|,)\s*(?:\*|authorization|cookie)\s*(?:,|$)/i;

export type PwaRequestPolicy =
  | 'network-only'
  | 'fingerprinted-asset'
  | 'public-static'
  | 'navigation-shell';

export type PwaRequestInput = {
  url: string;
  method: string;
  origin: string;
  mode?: string;
  hasAuthorizationHeader?: boolean;
};

export type PwaResponseLike = {
  status: number;
  type: string;
  headers: {
    get(name: string): string | null;
    has(name: string): boolean;
  };
};

function hasDeniedPrefix(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return DENIED_PATH_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`),
  );
}

export function classifyPwaRequest(input: PwaRequestInput): PwaRequestPolicy {
  if (input.method.toUpperCase() !== 'GET') return 'network-only';
  if (input.hasAuthorizationHeader) return 'network-only';

  let parsed: URL;
  try {
    parsed = new URL(input.url, input.origin);
  } catch {
    return 'network-only';
  }

  if (parsed.origin !== input.origin) return 'network-only';
  if (UNSAFE_PATH_PATTERN.test(parsed.pathname)) return 'network-only';
  if (hasDeniedPrefix(parsed.pathname)) return 'network-only';

  if (input.mode === 'navigate') {
    return 'navigation-shell';
  }

  // Query parameters can carry signed tokens or dynamic filters; never cache them.
  if (parsed.search !== '') return 'network-only';

  if (
    (PUBLIC_STATIC_PATHS as readonly string[]).includes(parsed.pathname)
  ) {
    return 'public-static';
  }

  if (FINGERPRINTED_ASSET_PATTERN.test(parsed.pathname)) {
    return 'fingerprinted-asset';
  }

  return 'network-only';
}

export function isCacheablePublicResponse(
  response: PwaResponseLike,
  options: { allowNoCache?: boolean } = {},
): boolean {
  if (response.status !== 200) return false;
  if (response.type !== 'basic') return false;
  if (response.headers.has('set-cookie')) return false;

  const cacheControl = response.headers.get('cache-control');
  if (cacheControl) {
    if (FORBIDDEN_STORE_PATTERN.test(cacheControl)) {
      return false;
    }
    if (!options.allowNoCache && NO_CACHE_DIRECTIVE_PATTERN.test(cacheControl)) {
      return false;
    }
  }

  const vary = response.headers.get('vary');
  if (vary && SENSITIVE_VARY_PATTERN.test(vary)) {
    return false;
  }

  return true;
}

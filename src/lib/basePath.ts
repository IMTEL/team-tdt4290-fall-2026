/**
 * The path the app is served under: '/kfi' on iplvr.it.ntnu.no (https://iplvr.it.ntnu.no/kfi/),
 * '' when it runs at the root (local development, tests).
 *
 * Set at build time with NEXT_PUBLIC_BASE_PATH; next.config.ts gives the same value to Next's
 * `basePath`. Next adds it to <Link>, router.push and its own assets by itself, but not to
 * fetch() URLs, plain <img> sources, CSS url()s or full-page redirects: those go through
 * withBasePath().
 */
export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

/** '/kfi/' and 'kfi' become '/kfi'; empty and '/' become ''. */
export function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}` : '';
}

/** `path` (starting with '/') under the app's base path: '/api/agents' -> '/kfi/api/agents'. */
export function withBasePath(path: string): string {
  return `${BASE_PATH}${path}`;
}

/**
 * A browser pathname ('/kfi/configure') as the app's own path ('/configure'), for code that reads
 * real URLs (link hrefs, window.location) and compares them with routes or hands them to
 * router.push, which adds the base path again.
 */
export function withoutBasePath(pathname: string): string {
  if (!BASE_PATH) return pathname;
  if (pathname === BASE_PATH) return '/';
  return pathname.startsWith(`${BASE_PATH}/`) ? pathname.slice(BASE_PATH.length) : pathname;
}

import { test as base, type APIRequestContext, type Page } from '@playwright/test';

export { expect } from '@playwright/test';
export type { Page } from '@playwright/test';

/**
 * The path the app is built under in this run: '' normally, '/kfi' when E2E_BASE_PATH=/kfi (as on
 * iplvr.it.ntnu.no). playwright.config.ts builds the app with the same value.
 */
export const BASE_PATH = (process.env.E2E_BASE_PATH ?? '').replace(/\/+$/, '');

/**
 * '/browse-agents' -> '/kfi/browse-agents'. Full URLs, relative paths and paths already under the
 * base path are left alone, so applying it twice is harmless (Playwright's request.post() calls
 * request.fetch(), and both are wrapped).
 */
export function underBasePath(url: string): string {
  if (!BASE_PATH || !url.startsWith('/') || url.startsWith('//')) return url;
  if (url === BASE_PATH || url.startsWith(`${BASE_PATH}/`) || url.startsWith(`${BASE_PATH}?`)) {
    return url;
  }
  // '/' is '/kfi', not '/kfi/': Next answers that with a redirect to '/kfi'.
  if (url === '/' || url.startsWith('/?') || url.startsWith('/#'))
    return `${BASE_PATH}${url.slice(1)}`;
  return `${BASE_PATH}${url}`;
}

/** The start page's URL: ends in '/' at the root, in '/kfi' (or '/kfi/') under the base path. */
export const HOME_URL = BASE_PATH
  ? new RegExp(`${BASE_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$`)
  : /\/$/;

const REQUEST_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'] as const;

/** Makes an APIRequestContext take the app's own paths ('/api/agents'). */
function requestWithBasePath(request: APIRequestContext): APIRequestContext {
  for (const method of REQUEST_METHODS) {
    const original = request[method].bind(request) as (url: unknown, options?: unknown) => unknown;
    (request as unknown as Record<string, unknown>)[method] = (url: unknown, options?: unknown) =>
      original(typeof url === 'string' ? underBasePath(url) : url, options);
  }
  return request;
}

/**
 * The page, with page.goto and page.request taking the app's own paths ('/templates'), so the
 * specs read the same with or without a base path. Playwright's baseURL can't do this: a path that
 * starts with '/' replaces the base URL's path.
 */
function withBasePath(page: Page): Page {
  if (!BASE_PATH) return page;
  const goto = page.goto.bind(page);
  page.goto = (url, options) => goto(underBasePath(url), options);
  requestWithBasePath(page.request);
  return page;
}

/** Use instead of @playwright/test's `test` in every spec. */
export const test = base.extend<{ page: Page; request: APIRequestContext }>({
  page: async ({ page }, provide) => {
    await provide(withBasePath(page));
  },
  request: async ({ request }, provide) => {
    await provide(BASE_PATH ? requestWithBasePath(request) : request);
  },
});

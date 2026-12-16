import { test as base, type Page } from '@playwright/test';

export { expect } from '@playwright/test';
export type { Page } from '@playwright/test';

/**
 * The path the app is built under in this run: '' normally, '/kfi' when E2E_BASE_PATH=/kfi (as on
 * iplvr.it.ntnu.no). playwright.config.ts builds the app with the same value.
 */
export const BASE_PATH = (process.env.E2E_BASE_PATH ?? '').replace(/\/+$/, '');

/** '/browse-agents' -> '/kfi/browse-agents'. Full URLs and relative paths are left alone. */
export function underBasePath(url: string): string {
  return BASE_PATH && url.startsWith('/') && !url.startsWith('//') ? `${BASE_PATH}${url}` : url;
}

const REQUEST_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'] as const;

/**
 * The page, with page.goto and page.request taking the app's own paths ('/templates'), so the
 * specs read the same with or without a base path. Playwright's baseURL can't do this: a path that
 * starts with '/' replaces the base URL's path.
 */
function withBasePath(page: Page): Page {
  if (!BASE_PATH) return page;

  const goto = page.goto.bind(page);
  page.goto = (url, options) => goto(underBasePath(url), options);

  const request = page.request;
  for (const method of REQUEST_METHODS) {
    const original = request[method].bind(request) as (url: unknown, options?: unknown) => unknown;
    (request as unknown as Record<string, unknown>)[method] = (url: unknown, options?: unknown) =>
      original(typeof url === 'string' ? underBasePath(url) : url, options);
  }
  return page;
}

/** Use instead of @playwright/test's `test` in every spec. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await use(withBasePath(page));
  },
});

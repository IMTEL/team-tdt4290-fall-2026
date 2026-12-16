import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * In production the app is served under /kfi, and a fetch to '/api/...' without it reaches
 * another app on the same host (the RAGdoll config frontend), which answers 404. That broke the
 * Maler page and every save in December 2026. This test builds each API client with
 * NEXT_PUBLIC_BASE_PATH=/kfi, calls every function that talks to our own /api routes, and
 * checks that each request goes to /kfi/api/...
 *
 * A new API client file belongs in CLIENTS below.
 */

type Fn = (...args: unknown[]) => unknown;

/** Module path -> the exported functions that call our /api routes. */
const CLIENTS: Record<string, string[]> = {
  '@/components/legalTemplates/api': [
    'fetchLegalTemplates',
    'fetchLegalTemplate',
    'saveLegalTemplate',
    'updateLegalTemplate',
    'deleteLegalTemplate',
  ],
  '@/components/profiles/api': [
    'fetchProfiles',
    'fetchProfile',
    'saveProfile',
    'updateProfile',
    'deleteProfile',
  ],
  '@/components/templates/api': [
    'saveTemplate',
    'fetchTemplate',
    'updateTemplate',
    'deleteTemplate',
  ],
  '@/components/templates/workplaceApi': [
    'fetchJobTemplates',
    'fetchJobTemplate',
    'saveJobTemplate',
    'updateJobTemplate',
    'deleteJobTemplate',
    'fetchIndustryTemplates',
    'saveIndustryTemplate',
    'updateIndustryTemplate',
    'deleteIndustryTemplate',
  ],
  '@/app/browse-agents/api': [
    'fetchAgents',
    'updateAgent',
    'cloneAgent',
    'publishAgent',
    'unpublishAgent',
    'deleteAgent',
  ],
  '@/app/configure/api': ['saveConfiguredAgent', 'fetchSavedTemplates'],
  '@/app/test-chat/api': ['rateReply', 'undoRating', 'requestObserverFeedback'],
  '@/components/chat/sendToAgent': ['sendToAgent'],
  '@/lib/counsellorProfileClient': ['saveCounsellorProfile'],
};

/** Arguments for functions that need a particular shape before they send anything. */
const ARGS: Record<string, unknown[]> = {
  rateReply: ['id-1', { rating: 'up', agentMessage: 'a', userMessage: 'u', comment: '' }],
  requestObserverFeedback: [[]],
  sendToAgent: ['id-1', []],
};
const DEFAULT_ARGS = ['id-1', { title: 'x', name: 'x', answers: {} }, 'id-2'];

const cases = Object.entries(CLIENTS).flatMap(([module, names]) =>
  names.map((name) => [`${module} ${name}`, module, name] as const),
);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('API clients under a base path', () => {
  it.each(cases)('%s requests /kfi/api/...', async (_label, module, name) => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/kfi');
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(typeof input === 'string' ? input : input.toString());
        return new Response('{}', { status: 500 });
      }),
    );

    const client = (await import(/* @vite-ignore */ module)) as Record<string, Fn>;
    expect(typeof client[name]).toBe('function');
    // Arguments only need to get the request sent; the 500 answer makes most calls throw.
    await Promise.resolve()
      .then(() => client[name](...(ARGS[name] ?? DEFAULT_ARGS)))
      .catch(() => undefined);

    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toMatch(/^\/kfi\/api\//);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { normalizeBasePath } from './basePath';

/** basePath.ts reads NEXT_PUBLIC_BASE_PATH once, at import: import it fresh with `value`. */
async function loadWith(value: string | undefined) {
  vi.resetModules();
  if (value === undefined) vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '');
  else vi.stubEnv('NEXT_PUBLIC_BASE_PATH', value);
  return import('./basePath');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('normalizeBasePath', () => {
  it.each([
    [undefined, ''],
    ['', ''],
    ['/', ''],
    ['  ', ''],
    ['kfi', '/kfi'],
    ['/kfi', '/kfi'],
    ['/kfi/', '/kfi'],
    ['//kfi//', '/kfi'],
    ['/apps/kfi/', '/apps/kfi'],
  ])('%j -> %j', (value, expected) => {
    expect(normalizeBasePath(value)).toBe(expected);
  });
});

describe('at the root (local development)', () => {
  it('leaves paths as they are', async () => {
    const { BASE_PATH, withBasePath, withoutBasePath } = await loadWith(undefined);

    expect(BASE_PATH).toBe('');
    expect(withBasePath('/api/agents')).toBe('/api/agents');
    expect(withoutBasePath('/configure')).toBe('/configure');
  });
});

describe('under /kfi (iplvr.it.ntnu.no)', () => {
  it('prefixes paths', async () => {
    const { BASE_PATH, withBasePath } = await loadWith('/kfi/');

    expect(BASE_PATH).toBe('/kfi');
    expect(withBasePath('/api/agents')).toBe('/kfi/api/agents');
    expect(withBasePath('/')).toBe('/kfi/');
  });

  it('strips the prefix from browser paths', async () => {
    const { withoutBasePath } = await loadWith('/kfi');

    expect(withoutBasePath('/kfi/configure')).toBe('/configure');
    expect(withoutBasePath('/kfi')).toBe('/');
    expect(withoutBasePath('/kfi/')).toBe('/');
    // Only a whole first segment counts as the prefix.
    expect(withoutBasePath('/kfifoo/configure')).toBe('/kfifoo/configure');
    expect(withoutBasePath('/other')).toBe('/other');
  });

  it('keeps the leave-wizard guard working', async () => {
    await loadWith('/kfi');
    const { leavesWizard } = await import('@/app/configure/LeaveWizardGuard');
    const origin = 'https://iplvr.it.ntnu.no';

    expect(leavesWizard('https://iplvr.it.ntnu.no/kfi/configure?draft=1', origin)).toBe(false);
    expect(leavesWizard('https://iplvr.it.ntnu.no/kfi/help', origin)).toBe(false);
    expect(leavesWizard('https://iplvr.it.ntnu.no/kfi/browse-agents', origin)).toBe(true);
  });

  it('points the avatars at the prefixed public folder', async () => {
    await loadWith('/kfi');
    const { avatarSrc, DEFAULT_AVATAR_SRC } = await import('@/domain/avatars');

    expect(avatarSrc('ugle')).toBe('/kfi/avatars/ugle.svg');
    expect(DEFAULT_AVATAR_SRC).toBe('/kfi/avatars/default.svg');
  });

  it('sends Keycloak logout back to the prefixed login page', async () => {
    await loadWith('/kfi');
    vi.stubEnv('KEYCLOAK_ISSUER', 'https://iplvr.it.ntnu.no/realms/ragdoll');
    vi.stubEnv('KEYCLOAK_CLIENT_ID', 'ragdoll-config');
    vi.stubEnv('NEXTAUTH_URL', 'https://iplvr.it.ntnu.no/kfi/api/auth');
    vi.doMock('@/lib/session-tokens', () => ({ getSessionJwt: async () => null }));
    const { POST } = await import('@/app/api/logout/route');
    const { NextRequest } = await import('next/server');

    const res = await POST(
      new NextRequest('https://iplvr.it.ntnu.no/kfi/api/logout', { method: 'POST' }),
    );
    const { keycloakLogoutUrl } = await res.json();

    expect(new URL(keycloakLogoutUrl).searchParams.get('post_logout_redirect_uri')).toBe(
      'https://iplvr.it.ntnu.no/kfi/login',
    );
    vi.doUnmock('@/lib/session-tokens');
  });
});

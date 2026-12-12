// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { MAX_SETTINGS_BYTES, setDaosForTests, TooLargeError, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { GET, PUT } from './route';

// Here we check what the route adds: the session check, validating the body, whose settings it
// reads and saves, and the status codes. Each test gets an empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

let daos: Daos;

function request(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/user-settings', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('GET /api/user-settings', () => {
  it('returns the counsellor’s settings', async () => {
    await daos.userSettings.save(USER, { language: 'nb' });
    await daos.userSettings.save(OTHER_USER, { language: 'en' });

    const res = await GET(request('GET'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ settings: { language: 'nb' } });
  });

  it('returns empty settings when none are saved', async () => {
    await daos.userSettings.save(OTHER_USER, { language: 'en' });

    expect(await (await GET(request('GET'))).json()).toEqual({ settings: {} });
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const get = vi.spyOn(daos.userSettings, 'get');

    const res = await GET(request('GET'));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Not signed in' });
    expect(get).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.userSettings, 'get').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('PUT /api/user-settings', () => {
  it('saves the settings and returns them', async () => {
    await daos.userSettings.save(OTHER_USER, { language: 'nb' });

    const res = await PUT(request('PUT', { settings: { language: 'en' } }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ settings: { language: 'en' } });
    expect(await daos.userSettings.get(USER)).toEqual({ language: 'en' });
    // Another counsellor's settings are left alone.
    expect(await daos.userSettings.get(OTHER_USER)).toEqual({ language: 'nb' });
  });

  it.each([
    ['the JSON is broken', '{', 'Invalid JSON'],
    ['settings is missing', {}, 'Invalid settings'],
    ['settings is a list', { settings: ['en'] }, 'Invalid settings'],
  ])('answers 400 and saves nothing when %s', async (_case, body, error) => {
    const res = await PUT(request('PUT', body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(await daos.userSettings.get(USER)).toEqual({});
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await PUT(request('PUT', { settings: { language: 'en' } }))).status).toBe(401);
    expect(await daos.userSettings.get(USER)).toEqual({});
  });

  it('answers 413 and saves nothing when the settings are too large', async () => {
    const settings = { notes: 'x'.repeat(MAX_SETTINGS_BYTES) };

    const res = await PUT(request('PUT', { settings }));

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Too large' });
    expect(await daos.userSettings.get(USER)).toEqual({});
  });

  it('answers 413 when the database says the settings are too large', async () => {
    vi.spyOn(daos.userSettings, 'save').mockRejectedValue(new TooLargeError('x', 1));

    expect((await PUT(request('PUT', { settings: { language: 'en' } }))).status).toBe(413);
  });

  it('answers 500 when the database fails', async () => {
    vi.spyOn(daos.userSettings, 'save').mockRejectedValue(new Error('connection reset'));

    const res = await PUT(request('PUT', { settings: { language: 'en' } }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

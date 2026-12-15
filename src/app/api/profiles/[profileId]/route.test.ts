// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { DELETE, GET, PUT } from './route';

// Here we check what the route adds: the session check, validating the body, that it only
// touches the counsellor's own profiles, and the status codes. Each test gets an empty in-memory
// database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const stored = {
  label: 'Profil A',
  age_range: null,
  experience_level: 'some',
  education: '',
  work_experience: '',
  languages: [],
  practice_areas: [],
  notes: '',
};

let daos: Daos;
let id: string;

function request(method: string, body?: unknown) {
  return new NextRequest(`http://localhost/api/profiles/${id}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
function params(profileId = id) {
  return { params: Promise.resolve({ profileId }) };
}

beforeEach(async () => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  id = (await daos.profiles.create(USER, stored)).id;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('GET /api/profiles/[profileId]', () => {
  it('returns the profile', async () => {
    const res = await GET(request('GET'), params());

    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({ id, experienceLevel: 'some' });
  });

  it('answers 404 when the counsellor has no profile with that id', async () => {
    const res = await GET(request('GET'), params('finnes-ikke'));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('answers 404 for another counsellor’s profile', async () => {
    const othersId = (await daos.profiles.create(OTHER_USER, stored)).id;

    expect((await GET(request('GET'), params(othersId))).status).toBe(404);
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const get = vi.spyOn(daos.profiles, 'get');

    expect((await GET(request('GET'), params())).status).toBe(401);
    expect(get).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.profiles, 'get').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('PUT /api/profiles/[profileId]', () => {
  it('saves the changes to the same profile', async () => {
    const res = await PUT(request('PUT', { label: 'Profil B', experienceLevel: 'some' }), params());

    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({ id, label: 'Profil B' });
    expect(await daos.profiles.get(USER, id)).toEqual({ ...stored, id, label: 'Profil B' });
  });

  it.each([
    ['the JSON is broken', '{', 'Invalid JSON'],
    ['the profile is invalid', { label: '' }, 'Invalid profile'],
  ])('answers 400 and saves nothing when %s', async (_case, body, error) => {
    const res = await PUT(request('PUT', body), params());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(await daos.profiles.get(USER, id)).toEqual({ ...stored, id });
  });

  it('answers 404 when the profile is gone', async () => {
    await daos.profiles.delete(USER, id);

    expect((await PUT(request('PUT', { label: 'A' }), params())).status).toBe(404);
    expect(await daos.profiles.list(USER)).toEqual([]);
  });

  it('answers 404 for another counsellor’s profile and leaves it unchanged', async () => {
    const othersId = (await daos.profiles.create(OTHER_USER, stored)).id;

    expect((await PUT(request('PUT', { label: 'A' }), params(othersId))).status).toBe(404);
    expect(await daos.profiles.get(OTHER_USER, othersId)).toEqual({ ...stored, id: othersId });
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await PUT(request('PUT', { label: 'A' }), params())).status).toBe(401);
    expect(await daos.profiles.get(USER, id)).toEqual({ ...stored, id });
  });
});

describe('DELETE /api/profiles/[profileId]', () => {
  it('deletes the profile and answers 204', async () => {
    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(204);
    expect(await daos.profiles.get(USER, id)).toBeNull();
  });

  it('answers 404 when the counsellor has no profile with that id', async () => {
    expect((await DELETE(request('DELETE'), params('finnes-ikke'))).status).toBe(404);
    expect(await daos.profiles.get(USER, id)).not.toBeNull();
  });

  it('answers 404 for another counsellor’s profile and leaves it', async () => {
    const othersId = (await daos.profiles.create(OTHER_USER, stored)).id;

    expect((await DELETE(request('DELETE'), params(othersId))).status).toBe(404);
    expect(await daos.profiles.get(OTHER_USER, othersId)).not.toBeNull();
  });

  it('answers 401 and deletes nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await DELETE(request('DELETE'), params())).status).toBe(401);
    expect(await daos.profiles.get(USER, id)).not.toBeNull();
  });

  it('answers 500 when the database fails', async () => {
    vi.spyOn(daos.profiles, 'delete').mockRejectedValue(new Error('connection reset'));

    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

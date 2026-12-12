// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { GET, POST } from './route';

// The DAOs and the mapper have their own tests. Here we only check what the route adds: the
// session check, validating the body, whose profiles it lists, and the status codes. Each test
// gets an empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const stored = {
  label: 'Profil A',
  age_range: '18-24',
  experience_level: null,
  education: '',
  work_experience: '',
  languages: [],
  practice_areas: ['Mestre nervøsitet'],
  notes: '',
};
const profile = {
  label: 'Profil A',
  ageRange: '18-24',
  experienceLevel: null,
  workExperience: '',
  education: '',
  languages: [],
  practiceAreas: ['Mestre nervøsitet'],
  notes: '',
};

let daos: Daos;

function request(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/profiles', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  // The route logs problems on purpose; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('GET /api/profiles', () => {
  it('lists the counsellor’s profiles', async () => {
    const saved = await daos.profiles.create(USER, stored);

    const res = await GET(request('GET'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profiles: [{ ...profile, id: saved.id }] });
  });

  it('leaves out other counsellors’ profiles', async () => {
    await daos.profiles.create(OTHER_USER, stored);

    expect(await (await GET(request('GET'))).json()).toEqual({ profiles: [] });
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const list = vi.spyOn(daos.profiles, 'list');

    const res = await GET(request('GET'));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Not signed in' });
    expect(list).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.profiles, 'list').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('POST /api/profiles', () => {
  it('saves the profile with the stored field names and returns it', async () => {
    const res = await POST(request('POST', profile));

    expect(res.status).toBe(201);
    const { profile: saved } = await res.json();
    expect(saved).toEqual({ ...profile, id: expect.any(String) });
    expect(await daos.profiles.list(USER)).toEqual([{ ...stored, id: saved.id }]);
  });

  it.each([
    ['the JSON is broken', '{', 'Invalid JSON'],
    ['the label is missing', { ageRange: '18-24' }, 'Invalid profile'],
    ['the age range is not one we offer', { label: 'A', ageRange: '33' }, 'Invalid profile'],
  ])('answers 400 and saves nothing when %s', async (_case, body, error) => {
    const res = await POST(request('POST', body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(await daos.profiles.list(USER)).toEqual([]);
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await POST(request('POST', { label: 'A' }))).status).toBe(401);
    expect(await daos.profiles.list(USER)).toEqual([]);
  });

  it('answers 500, not 401, when the database fails', async () => {
    vi.spyOn(daos.profiles, 'create').mockRejectedValue(new Error('connection reset'));

    const res = await POST(request('POST', { label: 'A' }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

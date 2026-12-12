// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, TooLargeError, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { GET, POST } from './route';

// The routes for stillingsmaler and bransjemaler are made by the same functions. These tests check
// what they add for stillingsmaler: the session check, the body, the type and the status codes.
// Each test gets an empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const job = {
  title: 'Lagermedarbeider natt',
  industry: 'Logistikk',
  sector: 'privat',
  description: 'Plukk og pakking om natten.',
  tasks: ['Plukking'],
  jobDescription: 'Jobber på et stort lager om natten.',
};
const stored = {
  type: 'job-template',
  name: job.title,
  description: job.description,
  content: {
    industry: 'Logistikk',
    sector: 'privat',
    tasks: ['Plukking'],
    jobDescription: job.jobDescription,
  },
};

let daos: Daos;

function request(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/job-templates', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  // The routes log problems on purpose; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('GET /api/job-templates', () => {
  it('lists the counsellor’s stillingsmaler, by their own type, leaving out broken ones', async () => {
    const saved = await daos.templates.create(USER, stored);
    await daos.templates.create(USER, { ...stored, content: {} });
    await daos.templates.create(USER, { ...stored, type: 'interviewer' });

    const res = await GET(request('GET'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ templates: [{ id: saved.id, ...job }] });
  });

  it('lists them newest first', async () => {
    const first = await daos.templates.create(USER, stored);
    const second = await daos.templates.create(USER, { ...stored, name: 'Truckfører' });

    const data = await (await GET(request('GET'))).json();

    expect(data.templates.map((t: { id: string }) => t.id)).toEqual([second.id, first.id]);
  });

  it('leaves out other counsellors’ stillingsmaler', async () => {
    await daos.templates.create(OTHER_USER, stored);

    expect(await (await GET(request('GET'))).json()).toEqual({ templates: [] });
  });

  it('is 401 without reading the database when not signed in', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const list = vi.spyOn(daos.templates, 'list');

    expect((await GET(request('GET'))).status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });

  it('is 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'list').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('POST /api/job-templates', () => {
  it('saves the stillingsmal with its own type and returns it', async () => {
    const res = await POST(request('POST', job));

    expect(res.status).toBe(201);
    const { template } = await res.json();
    expect(template).toEqual({ id: expect.any(String), ...job });
    expect(await daos.templates.list(USER, 'job-template')).toEqual([
      { ...stored, id: template.id },
    ]);
  });

  it('is 400 for a body that is not JSON or not a stillingsmal', async () => {
    const notJson = await POST(request('POST', '{'));
    expect(notJson.status).toBe(400);
    expect(await notJson.json()).toEqual({ error: 'Invalid JSON' });

    const invalid = await POST(request('POST', { ...job, title: '' }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'Invalid template' });

    expect(await daos.templates.list(USER, 'job-template')).toEqual([]);
  });

  it('is 401 and saves nothing when not signed in', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await POST(request('POST', job))).status).toBe(401);
    expect(await daos.templates.list(USER, 'job-template')).toEqual([]);
  });

  it('is 413 when the stillingsmal is too large to store', async () => {
    vi.spyOn(daos.templates, 'create').mockRejectedValue(new TooLargeError('x', 1));

    const res = await POST(request('POST', job));

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Too large' });
  });
});

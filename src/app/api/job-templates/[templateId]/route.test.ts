// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { DELETE, GET, PUT } from './route';

// These tests check that the routes only read, change or delete the counsellor's own
// stillingsmaler, never a template of another type or of another counsellor. Each test gets an
// empty in-memory database.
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
    industry: job.industry,
    sector: job.sector,
    tasks: job.tasks,
    jobDescription: job.jobDescription,
  },
};

let daos: Daos;
let id: string;

function params(templateId = id) {
  return { params: Promise.resolve({ templateId }) };
}

function request(method: string, json?: unknown) {
  return new NextRequest(`http://localhost/api/job-templates/${id}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
}

beforeEach(async () => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  id = (await daos.templates.create(USER, stored)).id;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('/api/job-templates/[templateId]', () => {
  it('returns the stillingsmal', async () => {
    const res = await GET(request('GET'), params());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ template: { id, ...job } });
  });

  it('replaces the stillingsmal', async () => {
    const res = await PUT(request('PUT', { ...job, title: 'Truckfører' }), params());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ template: { id, ...job, title: 'Truckfører' } });
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id, name: 'Truckfører' });
  });

  it('is 400 for a body that is not a stillingsmal', async () => {
    const res = await PUT(request('PUT', { ...job, sector: 'x' }), params());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid template' });
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('deletes the stillingsmal', async () => {
    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(204);
    expect(await daos.templates.get(USER, id)).toBeNull();
  });

  it('is 404 for a template of another type, and never changes or deletes it', async () => {
    const interviewer = {
      type: 'interviewer',
      name: 'Butikksjef',
      description: 'Vennlig',
      content: { focus: [], persona: 'En butikksjef' },
    };
    const otherId = (await daos.templates.create(USER, interviewer)).id;

    expect((await GET(request('GET'), params(otherId))).status).toBe(404);
    expect((await PUT(request('PUT', job), params(otherId))).status).toBe(404);
    expect((await DELETE(request('DELETE'), params(otherId))).status).toBe(404);
    expect(await daos.templates.get(USER, otherId)).toEqual({ ...interviewer, id: otherId });
  });

  it('is 404 for another counsellor’s stillingsmal, and never changes or deletes it', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await GET(request('GET'), params(othersId))).status).toBe(404);
    expect((await PUT(request('PUT', { ...job, title: 'X' }), params(othersId))).status).toBe(404);
    expect((await DELETE(request('DELETE'), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).toEqual({ ...stored, id: othersId });
  });

  it('is 404 when there is no such template', async () => {
    const res = await DELETE(request('DELETE'), params('finnes-ikke'));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('is 401 when not signed in, and changes nothing', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await GET(request('GET'), params())).status).toBe(401);
    expect((await PUT(request('PUT', { ...job, title: 'X' }), params())).status).toBe(401);
    expect((await DELETE(request('DELETE'), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('is 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'get').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

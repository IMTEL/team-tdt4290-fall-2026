// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { DELETE, GET, PUT } from './route';

// The routes for one template are made by the same function for stillingsmaler and bransjemaler.
// These tests check that they only read, change or delete the counsellor's own templates of their
// own type. Each test gets an empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const stored = {
  type: 'industry-template',
  name: 'Logistikk',
  description: 'Lager og transport.',
  content: { context: 'Truckførerbevis er vanlig.' },
};

let daos: Daos;
let id: string;

function params(templateId = id) {
  return { params: Promise.resolve({ templateId }) };
}

function request(method: string, json?: unknown) {
  return new NextRequest(`http://localhost/api/industry-templates/${id}`, {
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

describe('/api/industry-templates/[templateId]', () => {
  it('returns the bransjemal', async () => {
    const res = await GET(request('GET'), params());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      template: {
        id,
        name: 'Logistikk',
        description: 'Lager og transport.',
        context: 'Truckførerbevis er vanlig.',
      },
    });
  });

  it('replaces the bransjemal', async () => {
    const res = await PUT(request('PUT', { name: 'Lager', description: 'Ny.' }), params());

    expect(res.status).toBe(200);
    expect(await daos.templates.get(USER, id)).toEqual({
      id,
      type: 'industry-template',
      name: 'Lager',
      description: 'Ny.',
      content: { context: '' },
    });
  });

  it('deletes the bransjemal', async () => {
    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(204);
    expect(await daos.templates.get(USER, id)).toBeNull();
  });

  it('is 404 for a template of another type, and never changes or deletes it', async () => {
    const job = { ...stored, type: 'job-template' };
    const jobId = (await daos.templates.create(USER, job)).id;

    expect((await GET(request('GET'), params(jobId))).status).toBe(404);
    const put = await PUT(request('PUT', { name: 'X', description: 'Y' }), params(jobId));
    expect(put.status).toBe(404);
    expect((await DELETE(request('DELETE'), params(jobId))).status).toBe(404);
    expect(await daos.templates.get(USER, jobId)).toEqual({ ...job, id: jobId });
  });

  it('is 404 for another counsellor’s bransjemal, and never changes or deletes it', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await GET(request('GET'), params(othersId))).status).toBe(404);
    const put = await PUT(request('PUT', { name: 'X', description: 'Y' }), params(othersId));
    expect(put.status).toBe(404);
    expect((await DELETE(request('DELETE'), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).toEqual({ ...stored, id: othersId });
  });

  it('is 404 when there is no such template', async () => {
    expect((await DELETE(request('DELETE'), params('finnes-ikke'))).status).toBe(404);
    expect(await daos.templates.get(USER, id)).not.toBeNull();
  });

  it('is 401 when not signed in, and changes nothing', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await GET(request('GET'), params())).status).toBe(401);
    const put = await PUT(request('PUT', { name: 'X', description: 'Y' }), params());
    expect(put.status).toBe(401);
    expect((await DELETE(request('DELETE'), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('is 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'update').mockRejectedValue(new Error('connection reset'));

    const res = await PUT(request('PUT', { name: 'Lager', description: 'Ny.' }), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

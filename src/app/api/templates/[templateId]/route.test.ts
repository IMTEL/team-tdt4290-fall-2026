// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, TooLargeError, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { DELETE, GET, PUT } from './route';

// The DAOs and the mapper have their own tests. Here we only check what the route adds: the
// session check, validating the body, that it only touches the counsellor's own interviewer
// templates, and the status codes. Each test gets an empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const template = {
  agentType: 'interviewer',
  title: 'Butikksjef',
  description: 'Vennlig og direkte.',
  focus: ['Service'],
  persona: 'Intervjueren er butikksjef.',
};
const stored = {
  type: 'interviewer',
  name: 'Butikksjef',
  description: 'Vennlig og direkte.',
  content: { focus: ['Service'], persona: 'Intervjueren er butikksjef.' },
};
const changed = { ...template, title: 'Kassaleder', focus: ['Kasse'] };
const storedChanged = {
  ...stored,
  name: 'Kassaleder',
  content: { focus: ['Kasse'], persona: 'Intervjueren er butikksjef.' },
};
const jobTemplate = {
  type: 'job-template',
  name: 'Lagermedarbeider',
  description: 'Plukk og pakking.',
  content: { industry: 'Logistikk', sector: 'privat', tasks: [], jobDescription: 'Lager.' },
};

let daos: Daos;
let id: string;

function request(method: string, body?: unknown) {
  return new NextRequest(`http://localhost/api/templates/${id}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
function params(templateId = id) {
  return { params: Promise.resolve({ templateId }) };
}

beforeEach(async () => {
  getSessionUserIdMock.mockResolvedValue(USER);
  daos = createMemoryDaos();
  setDaosForTests(daos);
  id = (await daos.templates.create(USER, stored)).id;
  // The route logs problems on purpose; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setDaosForTests(undefined);
  vi.restoreAllMocks();
  getSessionUserIdMock.mockReset();
});

describe('GET /api/templates/[templateId]', () => {
  it('returns the template', async () => {
    const res = await GET(request('GET'), params());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ template: { ...template, id } });
  });

  it('answers 404 when the counsellor has no template with that id', async () => {
    const res = await GET(request('GET'), params('finnes-ikke'));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('answers 404 for another counsellor’s template', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await GET(request('GET'), params(othersId))).status).toBe(404);
  });

  it('answers 404 for a template that is not one of our interviewer templates', async () => {
    const otherId = (await daos.templates.create(USER, { ...stored, type: 'other' })).id;

    expect((await GET(request('GET'), params(otherId))).status).toBe(404);
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const get = vi.spyOn(daos.templates, 'get');

    expect((await GET(request('GET'), params())).status).toBe(401);
    expect(get).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'get').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('PUT /api/templates/[templateId]', () => {
  it('saves the changes to the same template and returns it', async () => {
    const res = await PUT(request('PUT', changed), params());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ template: { ...changed, id } });
    expect(await daos.templates.get(USER, id)).toEqual({ ...storedChanged, id });
  });

  it.each([
    ['the JSON is broken', '{', 'Invalid JSON'],
    ['the template is invalid', { ...template, persona: '' }, 'Invalid template'],
  ])('answers 400 and saves nothing when %s', async (_case, body, error) => {
    const res = await PUT(request('PUT', body), params());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('answers 404 when the template is gone', async () => {
    await daos.templates.delete(USER, id);

    expect((await PUT(request('PUT', changed), params())).status).toBe(404);
    expect(await daos.templates.list(USER, 'interviewer')).toEqual([]);
  });

  it('answers 404 for another counsellor’s template and leaves it unchanged', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await PUT(request('PUT', changed), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).toEqual({ ...stored, id: othersId });
  });

  it('answers 404 for a template of another kind and leaves it unchanged', async () => {
    const jobId = (await daos.templates.create(USER, jobTemplate)).id;

    expect((await PUT(request('PUT', changed), params(jobId))).status).toBe(404);
    expect(await daos.templates.get(USER, jobId)).toEqual({ ...jobTemplate, id: jobId });
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await PUT(request('PUT', changed), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('answers 413 when the template is too large to store', async () => {
    vi.spyOn(daos.templates, 'update').mockRejectedValue(new TooLargeError('x', 1));

    const res = await PUT(request('PUT', changed), params());

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Too large' });
  });
});

describe('DELETE /api/templates/[templateId]', () => {
  it('deletes the template and answers 204', async () => {
    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(204);
    expect(await daos.templates.get(USER, id)).toBeNull();
  });

  it('answers 404 when the counsellor has no template with that id', async () => {
    expect((await DELETE(request('DELETE'), params('finnes-ikke'))).status).toBe(404);
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('answers 404 for another counsellor’s template and leaves it', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await DELETE(request('DELETE'), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).not.toBeNull();
  });

  it('answers 404 for a template of another kind and leaves it', async () => {
    const jobId = (await daos.templates.create(USER, jobTemplate)).id;

    expect((await DELETE(request('DELETE'), params(jobId))).status).toBe(404);
    expect(await daos.templates.get(USER, jobId)).toEqual({ ...jobTemplate, id: jobId });
  });

  it('answers 401 and deletes nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await DELETE(request('DELETE'), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).not.toBeNull();
  });

  it('answers 500 when the database fails', async () => {
    vi.spyOn(daos.templates, 'delete').mockRejectedValue(new Error('connection reset'));

    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

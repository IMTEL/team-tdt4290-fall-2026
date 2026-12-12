// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, TooLargeError, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { GET, POST } from './route';

// The DAOs and the mapper have their own tests. Here we only check what the route adds: the
// session check, validating the body, which templates it lists, and the status codes. Each test
// gets an empty in-memory database, so we can check what the route really saved.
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

let daos: Daos;

function request(method: string, body?: unknown, query = '') {
  return new NextRequest(`http://localhost/api/templates${query}`, {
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

describe('GET /api/templates', () => {
  it('lists the counsellor’s templates for the agent type asked for', async () => {
    const saved = await daos.templates.create(USER, stored);

    const res = await GET(request('GET', undefined, '?agentType=interviewer'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ templates: [{ ...template, id: saved.id }] });
  });

  it.each([
    ['unknown', 'finnes-ikke'],
    ['only planned', 'teacher'],
  ])(
    'answers 400 without reading the database when the agent type is %s',
    async (_case, agentType) => {
      const list = vi.spyOn(daos.templates, 'list');

      const res = await GET(request('GET', undefined, `?agentType=${agentType}`));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'Unknown agent type' });
      expect(list).not.toHaveBeenCalled();
    },
  );

  it('lists the templates of every agent type templates can be made for without a type', async () => {
    const saved = await daos.templates.create(USER, stored);

    const res = await GET(request('GET'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ templates: [{ ...template, id: saved.id }] });
  });

  it('leaves out templates it cannot read', async () => {
    const saved = await daos.templates.create(USER, stored);
    await daos.templates.create(USER, { ...stored, content: {} });

    const data = await (await GET(request('GET'))).json();

    expect(data.templates.map((t: { id: string }) => t.id)).toEqual([saved.id]);
  });

  it('leaves out templates of other kinds and other counsellors’ templates', async () => {
    const saved = await daos.templates.create(USER, stored);
    await daos.templates.create(USER, { ...stored, type: 'job-template' });
    await daos.templates.create(OTHER_USER, stored);

    const data = await (await GET(request('GET'))).json();

    expect(data.templates.map((t: { id: string }) => t.id)).toEqual([saved.id]);
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const list = vi.spyOn(daos.templates, 'list');

    const res = await GET(request('GET'));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Not signed in' });
    expect(list).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'list').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('POST /api/templates', () => {
  it('saves the template as an interviewer template of the counsellor and returns it', async () => {
    const res = await POST(request('POST', template));

    expect(res.status).toBe(201);
    const { template: saved } = await res.json();
    expect(saved).toEqual({ ...template, id: expect.any(String) });
    expect(await daos.templates.list(USER, 'interviewer')).toEqual([{ ...stored, id: saved.id }]);
  });

  it.each([
    ['the JSON is broken', '{', 'Invalid JSON'],
    ['the template is invalid', { ...template, title: '' }, 'Invalid template'],
  ])('answers 400 and saves nothing when %s', async (_case, body, error) => {
    const res = await POST(request('POST', body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(await daos.templates.list(USER, 'interviewer')).toEqual([]);
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await POST(request('POST', template))).status).toBe(401);
    expect(await daos.templates.list(USER, 'interviewer')).toEqual([]);
  });

  it('answers 413 when the template is too large to store', async () => {
    vi.spyOn(daos.templates, 'create').mockRejectedValue(new TooLargeError('x', 1));

    const res = await POST(request('POST', template));

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Too large' });
  });
});

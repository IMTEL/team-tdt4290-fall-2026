// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, TooLargeError, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { GET, POST } from './route';

// The DAOs and the mapper have their own tests. Here we only check what the route adds: the
// session check, validating the body, the template type, and the status codes. Each test gets an
// empty in-memory database.
vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));

const getSessionUserIdMock = vi.mocked(getSessionUserId);

const USER = 'user-1';
const OTHER_USER = 'user-2';

const stored = {
  type: 'legal-framework',
  name: 'Arbeidsmiljøloven § 9-3',
  description: 'Helseopplysninger',
  content: { text: 'Ikke spør om helse.' },
};
const template = {
  title: 'Arbeidsmiljøloven § 9-3',
  description: 'Helseopplysninger',
  text: 'Ikke spør om helse.',
  builtIn: false,
};

let daos: Daos;

function request(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/legal-templates', {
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

describe('GET /api/legal-templates', () => {
  it('lists the counsellor’s legal templates, by their own type', async () => {
    const saved = await daos.templates.create(USER, stored);
    await daos.templates.create(USER, { ...stored, type: 'interviewer' });

    const res = await GET(request('GET'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ templates: [{ ...template, id: saved.id }] });
  });

  it('leaves out a template it cannot read', async () => {
    const saved = await daos.templates.create(USER, stored);
    await daos.templates.create(USER, { ...stored, content: {} });

    expect(await (await GET(request('GET'))).json()).toEqual({
      templates: [{ ...template, id: saved.id }],
    });
  });

  it('leaves out other counsellors’ legal templates', async () => {
    await daos.templates.create(OTHER_USER, stored);

    expect(await (await GET(request('GET'))).json()).toEqual({ templates: [] });
  });

  it('answers 401 without reading the database when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const list = vi.spyOn(daos.templates, 'list');

    expect((await GET(request('GET'))).status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });

  it('answers 500 without the database’s message when the database fails', async () => {
    vi.spyOn(daos.templates, 'list').mockRejectedValue(new Error('connection reset'));

    const res = await GET(request('GET'));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});

describe('POST /api/legal-templates', () => {
  it('saves the legal template and answers 201 with it', async () => {
    const res = await POST(
      request('POST', {
        title: template.title,
        description: template.description,
        text: template.text,
      }),
    );

    expect(res.status).toBe(201);
    const { template: saved } = await res.json();
    expect(saved).toEqual({ ...template, id: expect.any(String) });
    expect(await daos.templates.list(USER, 'legal-framework')).toEqual([
      { ...stored, id: saved.id },
    ]);
  });

  it('answers 400 and saves nothing for an invalid body', async () => {
    const invalid = await POST(request('POST', { title: 'Bare et navn' }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'Invalid legal template' });

    const notJson = await POST(request('POST', 'not json'));
    expect(notJson.status).toBe(400);
    expect(await notJson.json()).toEqual({ error: 'Invalid JSON' });

    expect(await daos.templates.list(USER, 'legal-framework')).toEqual([]);
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);
    const create = vi.spyOn(daos.templates, 'create');

    expect((await POST(request('POST', {}))).status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it('answers 413 when the legal template is too large to store', async () => {
    vi.spyOn(daos.templates, 'create').mockRejectedValue(new TooLargeError('x', 1));

    const res = await POST(
      request('POST', {
        title: template.title,
        description: template.description,
        text: template.text,
      }),
    );

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Too large' });
  });
});

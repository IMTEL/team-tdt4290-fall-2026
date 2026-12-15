// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { setDaosForTests, type Daos } from '@/server/dao';
import { createMemoryDaos } from '@/server/dao/memory';
import { DELETE, GET, PUT } from './route';

// Here we check what the route adds: the session check, the body, and that it only reads,
// changes or deletes the counsellor's own templates of the legal type. Each test gets an empty
// in-memory database.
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
const interviewerTemplate = {
  type: 'interviewer',
  name: 'Butikksjef',
  description: 'Vennlig',
  content: { focus: [], persona: 'En butikksjef' },
};
const body = { title: 'Ny tittel', description: 'Ny beskrivelse', text: 'Ny tekst' };

let daos: Daos;
let id: string;

function params(templateId = id) {
  return { params: Promise.resolve({ templateId }) };
}

function request(method: string, json?: unknown) {
  return new NextRequest(`http://localhost/api/legal-templates/${id}`, {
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

describe('GET /api/legal-templates/[templateId]', () => {
  it('gives the legal template', async () => {
    const res = await GET(request('GET'), params());

    expect(res.status).toBe(200);
    expect((await res.json()).template.title).toBe('Arbeidsmiljøloven § 9-3');
  });

  it('answers 404 for a template of another type, and for none', async () => {
    const otherId = (await daos.templates.create(USER, interviewerTemplate)).id;
    expect((await GET(request('GET'), params(otherId))).status).toBe(404);

    expect((await GET(request('GET'), params('finnes-ikke'))).status).toBe(404);
  });

  it('answers 404 for another counsellor’s legal template', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await GET(request('GET'), params(othersId))).status).toBe(404);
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

describe('PUT /api/legal-templates/[templateId]', () => {
  it('saves the changes and gives the template back', async () => {
    const res = await PUT(request('PUT', body), params());

    expect(res.status).toBe(200);
    expect((await res.json()).template).toEqual({ id, ...body, builtIn: false });
    expect(await daos.templates.get(USER, id)).toEqual({
      id,
      type: 'legal-framework',
      name: body.title,
      description: body.description,
      content: { text: body.text },
    });
  });

  it('never overwrites a template of another type', async () => {
    const otherId = (await daos.templates.create(USER, interviewerTemplate)).id;

    expect((await PUT(request('PUT', body), params(otherId))).status).toBe(404);
    expect(await daos.templates.get(USER, otherId)).toEqual({
      ...interviewerTemplate,
      id: otherId,
    });
  });

  it('never overwrites another counsellor’s legal template', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await PUT(request('PUT', body), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).toEqual({ ...stored, id: othersId });
  });

  it('answers 400 for an invalid body', async () => {
    const res = await PUT(request('PUT', { title: '' }), params());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid legal template' });
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });

  it('answers 401 and saves nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await PUT(request('PUT', body), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).toEqual({ ...stored, id });
  });
});

describe('DELETE /api/legal-templates/[templateId]', () => {
  it('deletes the legal template', async () => {
    const res = await DELETE(request('DELETE'), params());

    expect(res.status).toBe(204);
    expect(await daos.templates.get(USER, id)).toBeNull();
  });

  it('never deletes a template of another type', async () => {
    const otherId = (await daos.templates.create(USER, interviewerTemplate)).id;

    expect((await DELETE(request('DELETE'), params(otherId))).status).toBe(404);
    expect(await daos.templates.get(USER, otherId)).not.toBeNull();
  });

  it('never deletes another counsellor’s legal template', async () => {
    const othersId = (await daos.templates.create(OTHER_USER, stored)).id;

    expect((await DELETE(request('DELETE'), params(othersId))).status).toBe(404);
    expect(await daos.templates.get(OTHER_USER, othersId)).not.toBeNull();
  });

  it('answers 401 and deletes nothing when signed out', async () => {
    getSessionUserIdMock.mockResolvedValue(null);

    expect((await DELETE(request('DELETE'), params())).status).toBe(401);
    expect(await daos.templates.get(USER, id)).not.toBeNull();
  });
});

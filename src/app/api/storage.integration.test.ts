// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSessionUserId } from '@/lib/session-tokens';
import { closeSharedDb } from '@/server/dao/mongo';
import { APP_DATABASE, startTestMongo, type TestMongo } from '@/server/dao/testMongo';
import * as industryTemplateById from './industry-templates/[templateId]/route';
import * as jobTemplates from './job-templates/route';
import * as jobTemplateById from './job-templates/[templateId]/route';
import * as legalTemplates from './legal-templates/route';
import * as legalTemplateById from './legal-templates/[templateId]/route';
import * as profiles from './profiles/route';
import * as profileById from './profiles/[profileId]/route';
import * as templates from './templates/route';
import * as templateById from './templates/[templateId]/route';
import * as userSettings from './user-settings/route';

// Integration tests for everything the app stores itself: the real routes, through getDaos() and
// MONGODB_URI as in production, against a real mongod where the app logs in as its own restricted
// user. Only the login is faked: getSessionUserId says which counsellor is asking.

vi.mock('@/lib/session-tokens', () => ({ getSessionUserId: vi.fn() }));
const signedInAs = (userId: string | null) => vi.mocked(getSessionUserId).mockResolvedValue(userId);

const ALICE = 'keycloak-sub-alice';
const BOB = 'keycloak-sub-bob';

let mongo: TestMongo;

beforeAll(async () => {
  mongo = await startTestMongo();
  process.env.MONGODB_URI = mongo.appUri;
  process.env.MONGODB_DATABASE = APP_DATABASE;
  delete process.env.DATABASE_SYSTEM; // MongoDB, the default
}, 120_000); // The first run downloads mongod.

afterAll(async () => {
  await closeSharedDb();
  await mongo?.stop();
});

beforeEach(async () => {
  await mongo.clear();
  signedInAs(ALICE);
  // The routes log failures on purpose; keep the output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

// Request helpers. Route handlers take the request and, for /[id] routes, the id as params.
const url = 'http://localhost/api/test';
function req(method: string, body?: unknown, search = '') {
  return new NextRequest(url + search, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const templateParams = (templateId: string) => ({ params: Promise.resolve({ templateId }) });
const profileParams = (profileId: string) => ({ params: Promise.resolve({ profileId }) });

const job = {
  title: 'Lagermedarbeider natt',
  industry: 'Logistikk',
  sector: 'privat',
  description: 'Plukk og pakking om natten.',
  tasks: ['Plukking'],
  jobDescription: 'Jobber på et stort lager om natten.',
};
const interviewerTemplate = {
  agentType: 'interviewer',
  title: 'Butikksjef',
  description: 'Vennlig og direkte.',
  focus: ['Service'],
  persona: 'Intervjueren er butikksjef.',
};
const legal = {
  title: 'Arbeidsmiljøloven',
  description: 'Utdrag',
  text: '§ 13-1 Vern mot diskriminering',
};
const profile = {
  label: 'Profil A',
  ageRange: '25-29',
  experienceLevel: 'some',
  education: 'Videregående',
  workExperience: 'Butikk',
  languages: ['Norsk B1', 'Arabisk'],
  practiceAreas: ['Mestre nervøsitet'],
  notes: '',
};

async function createJob(as = ALICE): Promise<{ id: string }> {
  signedInAs(as);
  const res = await jobTemplates.POST(req('POST', job));
  expect(res.status).toBe(201);
  const { template } = await res.json();
  signedInAs(ALICE);
  return template;
}

describe('stillingsmaler (job templates), all the way to MongoDB', () => {
  it('saves, lists, reads, replaces and deletes one', async () => {
    const created = await createJob();
    expect(created).toMatchObject({ id: expect.any(String), title: job.title });

    const list = await (await jobTemplates.GET(req('GET'))).json();
    expect(list.templates.map((t: { id: string }) => t.id)).toEqual([created.id]);

    const read = await jobTemplateById.GET(req('GET'), templateParams(created.id));
    expect((await read.json()).template).toEqual(created);

    const replaced = await jobTemplateById.PUT(
      req('PUT', { ...job, title: 'Lagerleder' }),
      templateParams(created.id),
    );
    expect(replaced.status).toBe(200);
    expect((await replaced.json()).template).toMatchObject({ id: created.id, title: 'Lagerleder' });

    const deleted = await jobTemplateById.DELETE(req('DELETE'), templateParams(created.id));
    expect(deleted.status).toBe(204);
    expect(await mongo.appDb.collection('templates').countDocuments()).toBe(0);
  });

  it('stores it under the signed-in counsellor, whatever the body says', async () => {
    const res = await jobTemplates.POST(req('POST', { ...job, owner_id: BOB, ownerId: BOB }));
    expect(res.status).toBe(201);

    const doc = await mongo.appDb.collection('templates').findOne({});
    expect(doc).toMatchObject({ owner_id: ALICE, type: 'job-template', name: job.title });
    expect(doc).not.toHaveProperty('ownerId');
  });
});

describe('one counsellor never reaches another’s data', () => {
  it('templates: not listed, not found, not changed, not deleted', async () => {
    const alices = await createJob(ALICE);
    signedInAs(BOB);

    expect((await (await jobTemplates.GET(req('GET'))).json()).templates).toEqual([]);
    for (const res of [
      await jobTemplateById.GET(req('GET'), templateParams(alices.id)),
      await jobTemplateById.PUT(req('PUT', { ...job, title: 'Tatt' }), templateParams(alices.id)),
      await jobTemplateById.DELETE(req('DELETE'), templateParams(alices.id)),
    ]) {
      expect(res.status).toBe(404);
    }

    const doc = await mongo.appDb.collection('templates').findOne({});
    expect(doc).toMatchObject({ owner_id: ALICE, name: job.title });
  });

  it('profiles: not listed, not found, not changed, not deleted', async () => {
    const created = (await (await profiles.POST(req('POST', profile))).json()).profile;
    signedInAs(BOB);

    expect((await (await profiles.GET(req('GET'))).json()).profiles).toEqual([]);
    expect((await profileById.GET(req('GET'), profileParams(created.id))).status).toBe(404);
    expect(
      (await profileById.PUT(req('PUT', { ...profile, label: 'Tatt' }), profileParams(created.id)))
        .status,
    ).toBe(404);
    expect((await profileById.DELETE(req('DELETE'), profileParams(created.id))).status).toBe(404);

    signedInAs(ALICE);
    const read = await profileById.GET(req('GET'), profileParams(created.id));
    expect((await read.json()).profile).toEqual(created);
  });

  it('settings: each counsellor has their own', async () => {
    await userSettings.PUT(req('PUT', { settings: { profile: { name: 'Alice' } } }));
    signedInAs(BOB);

    expect(await (await userSettings.GET(req('GET'))).json()).toEqual({ settings: {} });
    await userSettings.PUT(req('PUT', { settings: { profile: { name: 'Bob' } } }));

    signedInAs(ALICE);
    expect(await (await userSettings.GET(req('GET'))).json()).toEqual({
      settings: { profile: { name: 'Alice' } },
    });
  });
});

describe('each kind of template stays in its own routes', () => {
  it('a stillingsmal is not a bransjemal, a lovverk or an intervjuermal', async () => {
    const created = await createJob();

    expect((await industryTemplateById.GET(req('GET'), templateParams(created.id))).status).toBe(
      404,
    );
    expect((await legalTemplateById.DELETE(req('DELETE'), templateParams(created.id))).status).toBe(
      404,
    );
    expect(
      (await templateById.PUT(req('PUT', interviewerTemplate), templateParams(created.id))).status,
    ).toBe(404);
    expect((await templateById.DELETE(req('DELETE'), templateParams(created.id))).status).toBe(404);

    // Still there, unchanged.
    const read = await jobTemplateById.GET(req('GET'), templateParams(created.id));
    expect((await read.json()).template).toMatchObject({ title: job.title });
  });

  it('lists each kind only in its own list', async () => {
    await createJob();
    await legalTemplates.POST(req('POST', legal));
    await templates.POST(req('POST', interviewerTemplate));

    const titles = async (res: Response) =>
      (await res.json()).templates.map((t: { title: string }) => t.title);
    expect(await titles(await jobTemplates.GET(req('GET')))).toEqual([job.title]);
    expect(await titles(await legalTemplates.GET(req('GET')))).toEqual([legal.title]);
    expect(await titles(await templates.GET(req('GET')))).toEqual([interviewerTemplate.title]);
  });
});

describe('job seeker profiles, all the way to MongoDB', () => {
  it('lists the most recently changed first', async () => {
    const a = (await (await profiles.POST(req('POST', { ...profile, label: 'A' }))).json()).profile;
    const b = (await (await profiles.POST(req('POST', { ...profile, label: 'B' }))).json()).profile;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await profileById.PUT(req('PUT', { ...profile, label: 'A, endret' }), profileParams(a.id));

    const list = (await (await profiles.GET(req('GET'))).json()).profiles;
    expect(list.map((p: { id: string }) => p.id)).toEqual([a.id, b.id]);
  });

  it('stores only the profile’s fields, under the signed-in counsellor', async () => {
    await profiles.POST(req('POST', { ...profile, name: 'Ola Nordmann', owner_id: BOB }));

    const doc = await mongo.appDb.collection('profiles').findOne({});
    expect(doc).toMatchObject({ owner_id: ALICE, label: 'Profil A', languages: profile.languages });
    expect(doc).not.toHaveProperty('name');
  });
});

describe('what the browser gets when something is wrong', () => {
  it('401 without a session, and nothing is stored', async () => {
    signedInAs(null);

    expect((await jobTemplates.POST(req('POST', job))).status).toBe(401);
    expect((await profiles.GET(req('GET'))).status).toBe(401);
    expect((await userSettings.PUT(req('PUT', { settings: {} }))).status).toBe(401);
    expect(await mongo.appDb.collection('templates').countDocuments()).toBe(0);
  });

  it('400 for a body that is not a template, and nothing is stored', async () => {
    const res = await jobTemplates.POST(req('POST', { ...job, title: '' }));

    expect(res.status).toBe(400);
    expect(await mongo.appDb.collection('templates').countDocuments()).toBe(0);
  });

  it('404 for an id that is not even a MongoDB id', async () => {
    expect((await jobTemplateById.GET(req('GET'), templateParams('not-an-id'))).status).toBe(404);
    expect((await profileById.DELETE(req('DELETE'), profileParams('{"$ne":null}'))).status).toBe(
      404,
    );
  });

  it('413 for settings over the limit, keeping the old ones', async () => {
    await userSettings.PUT(req('PUT', { settings: { theme: 'dark' } }));

    const res = await userSettings.PUT(req('PUT', { settings: { text: 'x'.repeat(20_000) } }));

    expect(res.status).toBe(413);
    expect(await (await userSettings.GET(req('GET'))).json()).toEqual({
      settings: { theme: 'dark' },
    });
  });

  it('503 while the database is down, and working again once it is back', async () => {
    await closeSharedDb();
    const uri = process.env.MONGODB_URI;
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:9/interviewconfig';
    process.env.MONGODB_TIMEOUT_MS = '300';
    try {
      const res = await profiles.GET(req('GET'));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'Database unavailable' });
    } finally {
      process.env.MONGODB_URI = uri;
      delete process.env.MONGODB_TIMEOUT_MS;
    }

    expect((await profiles.GET(req('GET'))).status).toBe(200);
  });
});

// @vitest-environment node
import { MongoServerError, MongoServerSelectionError } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { describeDaoContract } from './daoContract';
import { DatabaseConfigError } from './errors';
import { closeSharedDb, ensureIndexes, mongoDaosFor, sharedMongoDaos } from './mongo';
import { APP_DATABASE, OTHER_APP_DATABASE, startTestMongo, type TestMongo } from './testMongo';

// Integration tests: the MongoDB DAOs against a real mongod with login required, logged in as the
// app's own user, which may only use the app's database (as on the shared server).

let mongo: TestMongo;

beforeAll(async () => {
  mongo = await startTestMongo();
  await ensureIndexes(mongo.appDb);
}, 120_000); // The first run downloads mongod.

afterAll(async () => {
  await mongo?.stop();
});

beforeEach(async () => {
  await mongo.clear();
});

describe('contract', () => {
  describeDaoContract(() => mongoDaosFor(mongo.appDb));
});

describe('what is stored', () => {
  it('stores the owner and when a template was made and last changed', async () => {
    const daos = mongoDaosFor(mongo.appDb);
    const created = await daos.templates.create('alice', {
      type: 'job-template',
      name: 'Lager',
      description: '',
      content: { tasks: [] },
    });
    const before = await mongo.appDb.collection('templates').findOne({});

    await new Promise((resolve) => setTimeout(resolve, 5));
    await daos.templates.update('alice', created.id, {
      type: 'job-template',
      name: 'Lager, endret',
      description: '',
      content: { tasks: [] },
    });
    const after = await mongo.appDb.collection('templates').findOne({});

    expect(before).toMatchObject({ owner_id: 'alice', type: 'job-template', name: 'Lager' });
    expect(after?.name).toBe('Lager, endret');
    expect(after?.created_at).toEqual(before?.created_at);
    expect(after?.updated_at.getTime()).toBeGreaterThan(before?.updated_at.getTime());
  });

  it('keeps one settings document per counsellor, keyed by their id', async () => {
    const daos = mongoDaosFor(mongo.appDb);
    await daos.userSettings.save('alice', { theme: 'dark' });
    await daos.userSettings.save('alice', { theme: 'light' });

    expect(await mongo.appDb.collection('user_settings').find({}).toArray()).toEqual([
      { _id: 'alice', settings: { theme: 'light' }, updated_at: expect.any(Date) },
    ]);
  });

  it('has indexes for the owner’s lists', async () => {
    const names = async (collection: string) =>
      (await mongo.appDb.collection(collection).indexes()).map((index) => index.name);

    expect(await names('templates')).toContain('owner_type_newest');
    expect(await names('profiles')).toContain('owner_recent');
  });
});

describe('the app’s login on the shared server', () => {
  it('can create its indexes with readWrite alone', async () => {
    // Run again on purpose: the app does this on every start, as the restricted user.
    await expect(ensureIndexes(mongo.appDb)).resolves.toBeUndefined();
  });

  it('cannot read another app’s database', async () => {
    const otherDb = mongo.appDb.client.db(OTHER_APP_DATABASE);

    await expect(otherDb.collection('agents').findOne({})).rejects.toBeInstanceOf(MongoServerError);
    // Root can, so the data is there: the app is refused, not looking at nothing.
    expect(
      await mongo.rootClient.db(OTHER_APP_DATABASE).collection('agents').countDocuments(),
    ).toBe(1);
  });

  it('sees only its own database when it lists them', async () => {
    const { databases } = await mongo.appDb.admin().listDatabases({ nameOnly: true });

    expect(databases.map((database) => database.name)).toEqual([APP_DATABASE]);
  });
});

describe('sharedMongoDaos: connecting from MONGODB_URI', () => {
  const saved = { ...process.env };

  afterEach(async () => {
    await closeSharedDb();
    process.env = { ...saved };
  });

  it('connects with the app’s own login and uses MONGODB_DATABASE', async () => {
    process.env.MONGODB_URI = mongo.appUri;
    process.env.MONGODB_DATABASE = APP_DATABASE;

    await sharedMongoDaos().userSettings.save('alice', { theme: 'dark' });

    expect(await mongo.appDb.collection('user_settings').countDocuments()).toBe(1);
  });

  it('fails with a configuration error when MONGODB_URI is missing', async () => {
    delete process.env.MONGODB_URI;

    await expect(sharedMongoDaos().userSettings.get('alice')).rejects.toBeInstanceOf(
      DatabaseConfigError,
    );
  });

  it('is refused with a wrong password', async () => {
    process.env.MONGODB_URI = mongo.appUri.replace(':integration-test-password@', ':wrong@');

    await expect(sharedMongoDaos().userSettings.get('alice')).rejects.toThrow(/auth/i);
  });

  it('fails fast when the database is down, then connects once it is back', async () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:9/interviewconfig';
    process.env.MONGODB_TIMEOUT_MS = '300';
    await expect(sharedMongoDaos().userSettings.get('alice')).rejects.toBeInstanceOf(
      MongoServerSelectionError,
    );

    // A failed connection is not kept: the next request tries again.
    process.env.MONGODB_URI = mongo.appUri;
    expect(await sharedMongoDaos().userSettings.get('alice')).toEqual({});
  });
});

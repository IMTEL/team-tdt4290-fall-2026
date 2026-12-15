import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * A real MongoDB for the integration tests, set up like the shared server in iplvr-infra: login
 * required, and the app's own user (`interviewconfig_app`) may only read and write the
 * `interviewconfig` database (see iplvr-infra/mongo/provision.js). Another database stands in for
 * RAGdoll's, which the app must not reach.
 *
 * mongodb-memory-server downloads the mongod binary on first use (version in package.json,
 * `config.mongodbMemoryServer`) and caches it.
 */

export const APP_DATABASE = 'interviewconfig';
export const OTHER_APP_DATABASE = 'ragdoll_test';
const APP_USER = 'interviewconfig_app';
const APP_PASSWORD = 'integration-test-password';
const ROOT = { username: 'root', password: 'integration-test-root' };

export type TestMongo = {
  /** Connection string for the app's own user, as MONGODB_URI would hold it. */
  appUri: string;
  /** The app's database, through the app's own user: what the DAOs see. */
  appDb: Db;
  /** The root login, for setting up and inspecting what the app can't. */
  rootClient: MongoClient;
  /** Empties the app's database between tests. */
  clear(): Promise<void>;
  stop(): Promise<void>;
};

export async function startTestMongo(): Promise<TestMongo> {
  const server = await MongoMemoryServer.create({
    auth: { enable: true, customRootName: ROOT.username, customRootPwd: ROOT.password },
  });
  const host = server
    .getUri()
    .replace(/^mongodb:\/\//, '')
    .replace(/\/.*$/, '');

  const rootClient = new MongoClient(`mongodb://${host}/`, {
    auth: ROOT,
    authSource: 'admin',
  });
  await rootClient.connect();

  // The same user and role as iplvr-infra's provision.js creates on the server.
  await rootClient.db(APP_DATABASE).command({
    createUser: APP_USER,
    pwd: APP_PASSWORD,
    roles: [{ role: 'readWrite', db: APP_DATABASE }],
  });
  await rootClient.db(OTHER_APP_DATABASE).collection('agents').insertOne({ name: 'not yours' });

  const appUri = `mongodb://${APP_USER}:${APP_PASSWORD}@${host}/${APP_DATABASE}?authSource=${APP_DATABASE}`;
  const appClient = new MongoClient(appUri);
  await appClient.connect();
  const appDb = appClient.db(APP_DATABASE);

  return {
    appUri,
    appDb,
    rootClient,
    async clear() {
      const collections = await appDb.collections();
      await Promise.all(collections.map((collection) => collection.deleteMany({})));
    },
    async stop() {
      await appClient.close();
      await rootClient.close();
      await server.stop();
    },
  };
}

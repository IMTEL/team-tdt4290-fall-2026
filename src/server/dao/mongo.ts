import { MongoClient, ObjectId, type Collection, type Db } from 'mongodb';

import {
  assertMaxBytes,
  DatabaseConfigError,
  MAX_SETTINGS_BYTES,
  MAX_TEMPLATE_CONTENT_BYTES,
} from './errors';
import { profileFields, templateFields } from './fields';
import type {
  Daos,
  NewStoredProfile,
  NewStoredTemplate,
  ProfileDao,
  StoredProfile,
  StoredTemplate,
  TemplateDao,
  UserSettings,
  UserSettingsDao,
} from './types';

/**
 * The DAOs on MongoDB: the app's own database on the shared MongoDB server (iplvr-infra), which we
 * log in to as `interviewconfig_app`. That login can only use this one database.
 */

type TemplateDoc = Omit<StoredTemplate, 'id'> & {
  _id: ObjectId;
  owner_id: string;
  created_at: Date;
  updated_at: Date;
};

type ProfileDoc = Omit<StoredProfile, 'id'> & {
  _id: ObjectId;
  owner_id: string;
  created_at: Date;
  updated_at: Date;
};

/** One document per counsellor, with their Keycloak id as `_id`. */
type SettingsDoc = { _id: string; settings: UserSettings; updated_at: Date };

const COLLECTIONS = { templates: 'templates', profiles: 'profiles', settings: 'user_settings' };

/** The id as a MongoDB id, or null if it can't be one: then no record has it. */
function toObjectId(id: string): ObjectId | null {
  return /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null;
}

function toTemplate({ _id, type, name, description, content }: TemplateDoc): StoredTemplate {
  return { id: _id.toHexString(), type, name, description, content };
}

function toProfile(doc: ProfileDoc): StoredProfile {
  return {
    id: doc._id.toHexString(),
    label: doc.label,
    age_range: doc.age_range,
    experience_level: doc.experience_level,
    education: doc.education,
    work_experience: doc.work_experience,
    languages: doc.languages,
    practice_areas: doc.practice_areas,
    notes: doc.notes,
  };
}

/** Gives the DAOs the database, connected and with its indexes. */
type DbSource = () => Promise<Db>;

class MongoTemplateDao implements TemplateDao {
  constructor(private readonly db: DbSource) {}

  private async collection(): Promise<Collection<TemplateDoc>> {
    return (await this.db()).collection<TemplateDoc>(COLLECTIONS.templates);
  }

  async list(ownerId: string, type: string): Promise<StoredTemplate[]> {
    const docs = await (
      await this.collection()
    )
      .find({ owner_id: ownerId, type })
      .sort({ created_at: -1, _id: -1 })
      .toArray();
    return docs.map(toTemplate);
  }

  async get(ownerId: string, id: string): Promise<StoredTemplate | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const doc = await (await this.collection()).findOne({ _id, owner_id: ownerId });
    return doc && toTemplate(doc);
  }

  async create(ownerId: string, template: NewStoredTemplate): Promise<StoredTemplate> {
    assertMaxBytes(template.content, MAX_TEMPLATE_CONTENT_BYTES, 'Template content');
    const now = new Date();
    const doc: TemplateDoc = {
      _id: new ObjectId(),
      owner_id: ownerId,
      ...templateFields(template),
      created_at: now,
      updated_at: now,
    };
    await (await this.collection()).insertOne(doc);
    return toTemplate(doc);
  }

  async update(
    ownerId: string,
    id: string,
    template: NewStoredTemplate,
  ): Promise<StoredTemplate | null> {
    assertMaxBytes(template.content, MAX_TEMPLATE_CONTENT_BYTES, 'Template content');
    const _id = toObjectId(id);
    if (!_id) return null;
    const doc = await (
      await this.collection()
    ).findOneAndUpdate(
      { _id, owner_id: ownerId },
      { $set: { ...templateFields(template), updated_at: new Date() } },
      { returnDocument: 'after' },
    );
    return doc && toTemplate(doc);
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const _id = toObjectId(id);
    if (!_id) return false;
    const result = await (await this.collection()).deleteOne({ _id, owner_id: ownerId });
    return result.deletedCount === 1;
  }
}

class MongoProfileDao implements ProfileDao {
  constructor(private readonly db: DbSource) {}

  private async collection(): Promise<Collection<ProfileDoc>> {
    return (await this.db()).collection<ProfileDoc>(COLLECTIONS.profiles);
  }

  async list(ownerId: string): Promise<StoredProfile[]> {
    const docs = await (
      await this.collection()
    )
      .find({ owner_id: ownerId })
      .sort({ updated_at: -1, _id: -1 })
      .toArray();
    return docs.map(toProfile);
  }

  async get(ownerId: string, id: string): Promise<StoredProfile | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const doc = await (await this.collection()).findOne({ _id, owner_id: ownerId });
    return doc && toProfile(doc);
  }

  async create(ownerId: string, profile: NewStoredProfile): Promise<StoredProfile> {
    const now = new Date();
    const doc: ProfileDoc = {
      _id: new ObjectId(),
      owner_id: ownerId,
      ...profileFields(profile),
      created_at: now,
      updated_at: now,
    };
    await (await this.collection()).insertOne(doc);
    return toProfile(doc);
  }

  async update(
    ownerId: string,
    id: string,
    profile: NewStoredProfile,
  ): Promise<StoredProfile | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const doc = await (
      await this.collection()
    ).findOneAndUpdate(
      { _id, owner_id: ownerId },
      { $set: { ...profileFields(profile), updated_at: new Date() } },
      { returnDocument: 'after' },
    );
    return doc && toProfile(doc);
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const _id = toObjectId(id);
    if (!_id) return false;
    const result = await (await this.collection()).deleteOne({ _id, owner_id: ownerId });
    return result.deletedCount === 1;
  }
}

class MongoUserSettingsDao implements UserSettingsDao {
  constructor(private readonly db: DbSource) {}

  private async collection(): Promise<Collection<SettingsDoc>> {
    return (await this.db()).collection<SettingsDoc>(COLLECTIONS.settings);
  }

  async get(ownerId: string): Promise<UserSettings> {
    const doc = await (await this.collection()).findOne({ _id: ownerId });
    return doc?.settings ?? {};
  }

  async save(ownerId: string, settings: UserSettings): Promise<UserSettings> {
    assertMaxBytes(settings, MAX_SETTINGS_BYTES, 'Settings');
    await (
      await this.collection()
    ).updateOne({ _id: ownerId }, { $set: { settings, updated_at: new Date() } }, { upsert: true });
    return settings;
  }
}

/** Creates the indexes the DAOs' queries use. Safe to repeat. */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db
      .collection(COLLECTIONS.templates)
      .createIndex({ owner_id: 1, type: 1, created_at: -1 }, { name: 'owner_type_newest' }),
    db
      .collection(COLLECTIONS.profiles)
      .createIndex({ owner_id: 1, updated_at: -1 }, { name: 'owner_recent' }),
  ]);
}

/** DAOs over a database that is already connected and has its indexes. Used by the tests. */
export function mongoDaosFor(db: Db): Daos {
  const source = async () => db;
  return {
    templates: new MongoTemplateDao(source),
    profiles: new MongoProfileDao(source),
    userSettings: new MongoUserSettingsDao(source),
  };
}

// One connection pool for the whole process. Kept on globalThis so Next.js' reloads in development
// and its separate route bundles don't each open their own.
const DB_KEY = Symbol.for('interviewconfig.mongoDb');
type Connection = { client: MongoClient; db: Db };
type GlobalWithDb = typeof globalThis & { [DB_KEY]?: Promise<Connection> };

async function connect(): Promise<Connection> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new DatabaseConfigError('MONGODB_URI is not set');

  const client = new MongoClient(uri, {
    // Fail a request after 5 s, instead of the driver's 30 s, when the database is down.
    serverSelectionTimeoutMS: Number(process.env.MONGODB_TIMEOUT_MS) || 5000,
    appName: 'interviewconfig',
  });
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DATABASE || 'interviewconfig');
    await ensureIndexes(db);
    return { client, db };
  } catch (error) {
    // Otherwise every retry would leave another client open.
    await client.close().catch(() => {});
    throw error;
  }
}

/** The app's database, connecting on first use. A failed connection is retried on the next call. */
async function sharedDb(): Promise<Db> {
  const g = globalThis as GlobalWithDb;
  g[DB_KEY] ??= connect().catch((error: unknown) => {
    delete g[DB_KEY];
    throw error;
  });
  return (await g[DB_KEY]).db;
}

/** Closes the shared connection, so the next call connects again with the current settings. For tests. */
export async function closeSharedDb(): Promise<void> {
  const g = globalThis as GlobalWithDb;
  const connection = g[DB_KEY];
  delete g[DB_KEY];
  await connection?.then(({ client }) => client.close()).catch(() => {});
}

/** The DAOs on the database in MONGODB_URI and MONGODB_DATABASE. */
export function sharedMongoDaos(): Daos {
  return {
    templates: new MongoTemplateDao(sharedDb),
    profiles: new MongoProfileDao(sharedDb),
    userSettings: new MongoUserSettingsDao(sharedDb),
  };
}

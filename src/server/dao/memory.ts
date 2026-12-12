import { randomBytes } from 'node:crypto';

import { assertMaxBytes, MAX_SETTINGS_BYTES, MAX_TEMPLATE_CONTENT_BYTES } from './errors';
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
 * DAOs that keep everything in this process's memory, for tests and for the e2e tests' server.
 * Everything is lost on restart: never use them in production. They behave like the MongoDB DAOs;
 * `daoContract.ts` runs the same tests against both.
 */

type Row<T> = T & { ownerId: string; seq: number };

type Store = {
  templates: Map<string, Row<StoredTemplate>>;
  profiles: Map<string, Row<StoredProfile>>;
  settings: Map<string, UserSettings>;
  /** Orders rows by when they were saved, also within the same millisecond. */
  seq: number;
};

function emptyStore(): Store {
  return { templates: new Map(), profiles: new Map(), settings: new Map(), seq: 0 };
}

// Kept on globalThis: Next.js may load this module more than once (one copy per route bundle),
// and every route must see the same data.
const STORE_KEY = Symbol.for('interviewconfig.memoryStore');
type GlobalWithStore = typeof globalThis & { [STORE_KEY]?: Store };

function sharedStore(): Store {
  const g = globalThis as GlobalWithStore;
  g[STORE_KEY] ??= emptyStore();
  return g[STORE_KEY];
}

/** Looks like a MongoDB id, so ids are interchangeable between the two kinds of DAO. */
function newId(): string {
  return randomBytes(12).toString('hex');
}

/** A copy without our bookkeeping, so callers can't change what is stored. */
function strip<T>({ ownerId: _owner, seq: _seq, ...rest }: Row<T>): T {
  return structuredClone(rest) as T;
}

function newestFirst<T>(rows: Row<T>[]): Row<T>[] {
  return rows.sort((a, b) => b.seq - a.seq);
}

class MemoryTemplateDao implements TemplateDao {
  constructor(private readonly store: Store) {}

  async list(ownerId: string, type: string): Promise<StoredTemplate[]> {
    const rows = [...this.store.templates.values()].filter(
      (row) => row.ownerId === ownerId && row.type === type,
    );
    return newestFirst(rows).map(strip);
  }

  async get(ownerId: string, id: string): Promise<StoredTemplate | null> {
    const row = this.store.templates.get(id);
    return row && row.ownerId === ownerId ? strip(row) : null;
  }

  async create(ownerId: string, template: NewStoredTemplate): Promise<StoredTemplate> {
    assertMaxBytes(template.content, MAX_TEMPLATE_CONTENT_BYTES, 'Template content');
    const row = {
      ...structuredClone(templateFields(template)),
      id: newId(),
      ownerId,
      seq: ++this.store.seq,
    };
    this.store.templates.set(row.id, row);
    return strip(row);
  }

  async update(
    ownerId: string,
    id: string,
    template: NewStoredTemplate,
  ): Promise<StoredTemplate | null> {
    assertMaxBytes(template.content, MAX_TEMPLATE_CONTENT_BYTES, 'Template content');
    const row = this.store.templates.get(id);
    if (!row || row.ownerId !== ownerId) return null;
    // Templates stay in the order they were made, so `seq` is kept.
    const updated = { ...row, ...structuredClone(templateFields(template)) };
    this.store.templates.set(id, updated);
    return strip(updated);
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const row = this.store.templates.get(id);
    if (!row || row.ownerId !== ownerId) return false;
    return this.store.templates.delete(id);
  }
}

class MemoryProfileDao implements ProfileDao {
  constructor(private readonly store: Store) {}

  async list(ownerId: string): Promise<StoredProfile[]> {
    const rows = [...this.store.profiles.values()].filter((row) => row.ownerId === ownerId);
    return newestFirst(rows).map(strip);
  }

  async get(ownerId: string, id: string): Promise<StoredProfile | null> {
    const row = this.store.profiles.get(id);
    return row && row.ownerId === ownerId ? strip(row) : null;
  }

  async create(ownerId: string, profile: NewStoredProfile): Promise<StoredProfile> {
    const row = {
      ...structuredClone(profileFields(profile)),
      id: newId(),
      ownerId,
      seq: ++this.store.seq,
    };
    this.store.profiles.set(row.id, row);
    return strip(row);
  }

  async update(
    ownerId: string,
    id: string,
    profile: NewStoredProfile,
  ): Promise<StoredProfile | null> {
    const row = this.store.profiles.get(id);
    if (!row || row.ownerId !== ownerId) return null;
    // Profiles are listed most recently changed first, so a change moves it to the front.
    const updated = { ...row, ...structuredClone(profileFields(profile)), seq: ++this.store.seq };
    this.store.profiles.set(id, updated);
    return strip(updated);
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const row = this.store.profiles.get(id);
    if (!row || row.ownerId !== ownerId) return false;
    return this.store.profiles.delete(id);
  }
}

class MemoryUserSettingsDao implements UserSettingsDao {
  constructor(private readonly store: Store) {}

  async get(ownerId: string): Promise<UserSettings> {
    return structuredClone(this.store.settings.get(ownerId) ?? {});
  }

  async save(ownerId: string, settings: UserSettings): Promise<UserSettings> {
    assertMaxBytes(settings, MAX_SETTINGS_BYTES, 'Settings');
    this.store.settings.set(ownerId, structuredClone(settings));
    return structuredClone(settings);
  }
}

function daosOver(store: Store): Daos {
  return {
    templates: new MemoryTemplateDao(store),
    profiles: new MemoryProfileDao(store),
    userSettings: new MemoryUserSettingsDao(store),
  };
}

/** DAOs over the store shared by the whole process. What DATABASE_SYSTEM=memory uses. */
export function sharedMemoryDaos(): Daos {
  return daosOver(sharedStore());
}

/** DAOs over a store of their own, empty. For tests: each test gets a clean database. */
export function createMemoryDaos(): Daos {
  return daosOver(emptyStore());
}

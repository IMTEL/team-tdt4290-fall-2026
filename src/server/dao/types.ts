/**
 * The app's data layer: what we store in our own database, and the DAOs that store it.
 *
 * Routes only use these interfaces, through `getDaos()` in `./index.ts`; they never see which
 * database is behind them. Every method takes the owner, the logged-in counsellor's Keycloak id,
 * and only ever reads or changes that owner's records. Agents are not here: they live in RAGdoll.
 */

/**
 * A saved template. `type` tells the kinds apart (an agent type such as `interviewer`,
 * `job-template`, `industry-template`, `legal-framework`); the mappers decide `content`'s shape.
 */
export type StoredTemplate = {
  id: string;
  type: string;
  name: string;
  description: string;
  content: Record<string, unknown>;
};

/** A template to save. The DAO gives it its id. */
export type NewStoredTemplate = Omit<StoredTemplate, 'id'>;

/** A job seeker profile (jobbsøkermal). Anonymous: never a name or anything else identifying. */
export type StoredProfile = {
  id: string;
  label: string;
  age_range: string | null;
  experience_level: string | null;
  education: string;
  work_experience: string;
  languages: string[];
  practice_areas: string[];
  notes: string;
};

/** A profile to save. The DAO gives it its id. */
export type NewStoredProfile = Omit<StoredProfile, 'id'>;

/** A counsellor's settings for this app. We decide the shape. */
export type UserSettings = Record<string, unknown>;

export interface TemplateDao {
  /** The owner's templates of one type, newest first. */
  list(ownerId: string, type: string): Promise<StoredTemplate[]>;
  /** One of the owner's templates, of any type. Null if the owner has none with this id. */
  get(ownerId: string, id: string): Promise<StoredTemplate | null>;
  /** Throws TooLargeError if `content` is over MAX_TEMPLATE_CONTENT_BYTES. */
  create(ownerId: string, template: NewStoredTemplate): Promise<StoredTemplate>;
  /** Replaces one of the owner's templates. Null if the owner has none with this id. */
  update(ownerId: string, id: string, template: NewStoredTemplate): Promise<StoredTemplate | null>;
  /** False if the owner has no template with this id. */
  delete(ownerId: string, id: string): Promise<boolean>;
}

export interface ProfileDao {
  /** The owner's profiles, most recently changed first. */
  list(ownerId: string): Promise<StoredProfile[]>;
  /** Null if the owner has no profile with this id. */
  get(ownerId: string, id: string): Promise<StoredProfile | null>;
  create(ownerId: string, profile: NewStoredProfile): Promise<StoredProfile>;
  /** Replaces one of the owner's profiles. Null if the owner has none with this id. */
  update(ownerId: string, id: string, profile: NewStoredProfile): Promise<StoredProfile | null>;
  /** False if the owner has no profile with this id. */
  delete(ownerId: string, id: string): Promise<boolean>;
}

export interface UserSettingsDao {
  /** The owner's settings. Empty if none are saved. */
  get(ownerId: string): Promise<UserSettings>;
  /** Replaces the owner's settings. Throws TooLargeError if over MAX_SETTINGS_BYTES. */
  save(ownerId: string, settings: UserSettings): Promise<UserSettings>;
}

export type Daos = {
  templates: TemplateDao;
  profiles: ProfileDao;
  userSettings: UserSettingsDao;
};

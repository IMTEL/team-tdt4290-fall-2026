import { DatabaseConfigError } from './errors';
import { sharedMemoryDaos } from './memory';
import { sharedMongoDaos } from './mongo';
import type { Daos } from './types';

export type * from './types';
export { MAX_SETTINGS_BYTES, MAX_TEMPLATE_CONTENT_BYTES, TooLargeError } from './errors';

let daos: Daos | undefined;
let override: Daos | undefined;

/**
 * The app's DAOs. DATABASE_SYSTEM chooses what is behind them:
 * - `mongodb` (the default): the database in MONGODB_URI.
 * - `memory`: this process's memory, lost on restart. Only for the e2e tests and trying the app
 *   without a database.
 */
export function getDaos(): Daos {
  if (override) return override;
  if (daos) return daos;

  const system = (process.env.DATABASE_SYSTEM || 'mongodb').toLowerCase();
  if (system === 'mongodb') {
    daos = sharedMongoDaos();
  } else if (system === 'memory') {
    console.warn(
      'DATABASE_SYSTEM=memory: saved templates, profiles and settings are lost on restart',
    );
    daos = sharedMemoryDaos();
  } else {
    throw new DatabaseConfigError(`Unknown DATABASE_SYSTEM "${system}" (use mongodb or memory)`);
  }
  return daos;
}

/** Makes getDaos() return these, or go back to normal with undefined. Only for tests. */
export function setDaosForTests(testDaos: Daos | undefined): void {
  override = testDaos;
}

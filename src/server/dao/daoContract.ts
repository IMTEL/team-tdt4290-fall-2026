import { describe, expect, it } from 'vitest';

import { MAX_SETTINGS_BYTES, MAX_TEMPLATE_CONTENT_BYTES, TooLargeError } from './errors';
import type { Daos, NewStoredProfile, NewStoredTemplate } from './types';

/**
 * What every implementation of the DAOs must do. `memory.test.ts` runs it against the in-memory
 * DAOs and `mongo.integration.test.ts` against MongoDB, so the fake the other tests use behaves
 * like the real thing. `daos()` must give DAOs over an empty database.
 */
export function describeDaoContract(daos: () => Daos) {
  const ALICE = 'keycloak-user-alice';
  const BOB = 'keycloak-user-bob';
  /** A well-formed id that no record has. */
  const UNKNOWN_ID = '0123456789abcdef01234567';

  const template = (over: Partial<NewStoredTemplate> = {}): NewStoredTemplate => ({
    type: 'job-template',
    name: 'Lagermedarbeider',
    description: 'Natt',
    content: { tasks: ['Plukking'], nested: { sector: 'privat' } },
    ...over,
  });

  const profile = (over: Partial<NewStoredProfile> = {}): NewStoredProfile => ({
    label: 'Profil A',
    age_range: '25-29',
    experience_level: 'some',
    education: 'Videregående',
    work_experience: '',
    languages: ['Norsk B1'],
    practice_areas: ['Mestre nervøsitet'],
    notes: '',
    ...over,
  });

  /** A value that takes more than `bytes` as JSON. */
  const over = (bytes: number) => ({ text: 'x'.repeat(bytes) });

  describe('TemplateDao', () => {
    it('creates a template with an id and gets it back', async () => {
      const created = await daos().templates.create(ALICE, template());

      expect(created).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), ...template() });
      expect(await daos().templates.get(ALICE, created.id)).toEqual(created);
    });

    it('lists only the owner’s templates of the type asked for, newest first', async () => {
      const { templates } = daos();
      const first = await templates.create(ALICE, template({ name: 'First' }));
      const second = await templates.create(ALICE, template({ name: 'Second' }));
      await templates.create(ALICE, template({ type: 'legal-framework' }));
      await templates.create(BOB, template({ name: 'Bob’s' }));

      expect(await templates.list(ALICE, 'job-template')).toEqual([second, first]);
      expect(await templates.list(ALICE, 'industry-template')).toEqual([]);
    });

    it('keeps templates in the order they were made when one is changed', async () => {
      const { templates } = daos();
      const first = await templates.create(ALICE, template({ name: 'First' }));
      const second = await templates.create(ALICE, template({ name: 'Second' }));
      const changed = await templates.update(ALICE, first.id, template({ name: 'First, changed' }));

      expect(await templates.list(ALICE, 'job-template')).toEqual([second, changed]);
    });

    it('replaces a template, keeping its id', async () => {
      const { templates } = daos();
      const created = await templates.create(ALICE, template());
      const replacement = template({ name: 'Ny', description: '', content: { tasks: [] } });

      const updated = await templates.update(ALICE, created.id, replacement);

      expect(updated).toEqual({ id: created.id, ...replacement });
      expect(await templates.get(ALICE, created.id)).toEqual(updated);
    });

    it('deletes a template once', async () => {
      const { templates } = daos();
      const created = await templates.create(ALICE, template());

      expect(await templates.delete(ALICE, created.id)).toBe(true);
      expect(await templates.get(ALICE, created.id)).toBeNull();
      expect(await templates.delete(ALICE, created.id)).toBe(false);
    });

    it('never lets another owner read, change or delete a template', async () => {
      const { templates } = daos();
      const alices = await templates.create(ALICE, template());

      expect(await templates.get(BOB, alices.id)).toBeNull();
      expect(await templates.update(BOB, alices.id, template({ name: 'Taken' }))).toBeNull();
      expect(await templates.delete(BOB, alices.id)).toBe(false);
      expect(await templates.list(BOB, 'job-template')).toEqual([]);
      expect(await templates.get(ALICE, alices.id)).toEqual(alices);
    });

    it('finds nothing for an id no template has, well-formed or not', async () => {
      const { templates } = daos();
      for (const id of [UNKNOWN_ID, 'not-an-id', '', '{"$ne":null}']) {
        expect(await templates.get(ALICE, id)).toBeNull();
        expect(await templates.update(ALICE, id, template())).toBeNull();
        expect(await templates.delete(ALICE, id)).toBe(false);
      }
    });

    it('stores only a template’s own fields', async () => {
      const { templates } = daos();
      const sneaky = { ...template(), owner_id: BOB, ownerId: BOB, id: UNKNOWN_ID, extra: 1 };

      const created = await templates.create(ALICE, sneaky as NewStoredTemplate);

      expect(created.id).not.toBe(UNKNOWN_ID);
      expect(await templates.get(ALICE, created.id)).toEqual({ id: created.id, ...template() });
      expect(await templates.list(BOB, 'job-template')).toEqual([]);
    });

    it('refuses content over the limit, and stores nothing', async () => {
      const { templates } = daos();
      const tooBig = template({ content: over(MAX_TEMPLATE_CONTENT_BYTES) });
      await expect(templates.create(ALICE, tooBig)).rejects.toBeInstanceOf(TooLargeError);
      expect(await templates.list(ALICE, 'job-template')).toEqual([]);

      const created = await templates.create(ALICE, template());
      await expect(templates.update(ALICE, created.id, tooBig)).rejects.toBeInstanceOf(
        TooLargeError,
      );
      expect(await templates.get(ALICE, created.id)).toEqual(created);
    });

    it('hands out copies, so changing one does not change what is stored', async () => {
      const { templates } = daos();
      const created = await templates.create(ALICE, template());

      (created.content.tasks as string[]).push('Changed afterwards');

      expect((await templates.get(ALICE, created.id))?.content.tasks).toEqual(['Plukking']);
    });
  });

  describe('ProfileDao', () => {
    it('creates a profile with an id and gets it back', async () => {
      const created = await daos().profiles.create(ALICE, profile());

      expect(created).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), ...profile() });
      expect(await daos().profiles.get(ALICE, created.id)).toEqual(created);
    });

    it('lists the owner’s profiles, most recently changed first', async () => {
      const { profiles } = daos();
      const a = await profiles.create(ALICE, profile({ label: 'A' }));
      const b = await profiles.create(ALICE, profile({ label: 'B' }));
      await profiles.create(BOB, profile({ label: 'Bob’s' }));
      expect((await profiles.list(ALICE)).map((p) => p.label)).toEqual(['B', 'A']);

      // Make sure the change lands in a later millisecond than b was made in.
      await new Promise((resolve) => setTimeout(resolve, 5));
      await profiles.update(ALICE, a.id, profile({ label: 'A, changed' }));

      expect((await profiles.list(ALICE)).map((p) => p.id)).toEqual([a.id, b.id]);
    });

    it('replaces and deletes a profile', async () => {
      const { profiles } = daos();
      const created = await profiles.create(ALICE, profile());
      const replacement = profile({ label: 'Ny', age_range: null, experience_level: null });

      expect(await profiles.update(ALICE, created.id, replacement)).toEqual({
        id: created.id,
        ...replacement,
      });
      expect(await profiles.delete(ALICE, created.id)).toBe(true);
      expect(await profiles.get(ALICE, created.id)).toBeNull();
      expect(await profiles.delete(ALICE, created.id)).toBe(false);
    });

    it('never lets another owner read, change or delete a profile', async () => {
      const { profiles } = daos();
      const alices = await profiles.create(ALICE, profile());

      expect(await profiles.get(BOB, alices.id)).toBeNull();
      expect(await profiles.update(BOB, alices.id, profile({ label: 'Taken' }))).toBeNull();
      expect(await profiles.delete(BOB, alices.id)).toBe(false);
      expect(await profiles.list(BOB)).toEqual([]);
      expect(await profiles.get(ALICE, alices.id)).toEqual(alices);
    });

    it('finds nothing for an id no profile has', async () => {
      const { profiles } = daos();
      for (const id of [UNKNOWN_ID, 'not-an-id']) {
        expect(await profiles.get(ALICE, id)).toBeNull();
        expect(await profiles.update(ALICE, id, profile())).toBeNull();
        expect(await profiles.delete(ALICE, id)).toBe(false);
      }
    });

    it('stores only a profile’s own fields', async () => {
      const { profiles } = daos();
      const sneaky = { ...profile(), owner_id: BOB, name: 'Ola Nordmann' };

      const created = await profiles.create(ALICE, sneaky as NewStoredProfile);

      expect(await profiles.get(ALICE, created.id)).toEqual({ id: created.id, ...profile() });
      expect(await profiles.list(BOB)).toEqual([]);
    });
  });

  describe('UserSettingsDao', () => {
    it('is empty for an owner who has saved nothing', async () => {
      expect(await daos().userSettings.get(ALICE)).toEqual({});
    });

    it('saves settings per owner, replacing what was there', async () => {
      const { userSettings } = daos();
      await userSettings.save(ALICE, { profile: { name: 'Alice' }, theme: 'dark' });
      await userSettings.save(BOB, { theme: 'light' });

      expect(await userSettings.save(ALICE, { theme: 'light' })).toEqual({ theme: 'light' });

      expect(await userSettings.get(ALICE)).toEqual({ theme: 'light' });
      expect(await userSettings.get(BOB)).toEqual({ theme: 'light' });
    });

    it('refuses settings over the limit and keeps the old ones', async () => {
      const { userSettings } = daos();
      await userSettings.save(ALICE, { theme: 'dark' });

      await expect(userSettings.save(ALICE, over(MAX_SETTINGS_BYTES))).rejects.toBeInstanceOf(
        TooLargeError,
      );
      expect(await userSettings.get(ALICE)).toEqual({ theme: 'dark' });
    });
  });
}

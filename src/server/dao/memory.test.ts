// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { describeDaoContract } from './daoContract';
import { createMemoryDaos, sharedMemoryDaos } from './memory';
import type { Daos } from './types';

let daos: Daos;
beforeEach(() => {
  daos = createMemoryDaos();
});

describeDaoContract(() => daos);

describe('memory DAOs', () => {
  it('keep each createMemoryDaos() apart, so tests never see each other’s data', async () => {
    await daos.userSettings.save('alice', { theme: 'dark' });

    expect(await createMemoryDaos().userSettings.get('alice')).toEqual({});
  });

  it('share one store between every sharedMemoryDaos(), like one database', async () => {
    await sharedMemoryDaos().userSettings.save('shared-alice', { theme: 'dark' });

    expect(await sharedMemoryDaos().userSettings.get('shared-alice')).toEqual({ theme: 'dark' });
  });
});

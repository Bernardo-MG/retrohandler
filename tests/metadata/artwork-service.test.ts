import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArtworkService } from '../../src/main/metadata';
import type { ArtworkProvider } from '../../src/main/metadata/artwork-provider';
import { registryOf } from '../helpers/registry';

test('artwork workflow selects the requested provider and rejects unknown IDs', async () => {
  const lookup = { system: 'nes', names: ['Game'] };
  const search = { system: 'nes', query: 'Game', regionHint: '', refresh: false };
  const first: ArtworkProvider = {
    id: 'first',
    name: 'First',
    findCover: async () => {
      throw new Error('Wrong provider');
    },
    searchCovers: async () => {
      throw new Error('Wrong provider');
    }
  };
  const second: ArtworkProvider = {
    id: 'second',
    name: 'Second',
    findCover: async (query) => {
      assert.deepEqual(query, lookup);
      return 'cover.png';
    },
    searchCovers: async (query) => {
      assert.deepEqual(query, search);
      return [];
    }
  };
  const service = new ArtworkService(registryOf(first, second));
  assert.equal(await service.findCover('second', lookup), 'cover.png');
  assert.deepEqual(await service.searchCovers('second', search), []);
  await assert.rejects(service.findCover('missing', lookup), /Unknown artwork provider/);
  await assert.rejects(service.searchCovers('missing', search), /Unknown artwork provider/);
});

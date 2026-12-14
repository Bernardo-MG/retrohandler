import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channels } from '../../src/ipc-channels';
import type { ArtworkProvider, MetadataProvider } from '../../src/main/plugins/capabilities';
import type { GameMetadata, GameMetadataInput } from '../../src/contracts/metadata';
import { registryOf } from '../helpers/registry';
import { metadataIpc } from '../helpers/metadata-ipc';

const target = { romId: 'rom' };
const fields: GameMetadataInput = {
  title: 'Game',
  description: '',
  released: '',
  developer: '',
  publisher: '',
  genre: '',
  provider: 'manual',
  providerId: null,
  providerSlug: null
};

test('metadata IPC distinguishes omitted artwork from explicit clearing and validates input', async () => {
  const received: GameMetadataInput[] = [];
  const invoke = metadataIpc({
    metadataProviders: registryOf<MetadataProvider>(),
    artwork: registryOf<ArtworkProvider>(),
    repository: {
      saveMetadata: (romId, input) => {
        received.push(input);
        return { romId, ...input, artworkId: input.artworkId ?? null };
      }
    }
  });
  const result = await invoke<GameMetadata>(channels.metadataSave, target, fields);
  assert.equal(result.title, 'Game');
  await invoke(channels.metadataSave, target, { ...fields, artworkId: null });
  await invoke(channels.metadataSave, target, { ...fields, artworkId: 'image.png' });
  assert.equal(Object.hasOwn(received[0], 'artworkId'), false);
  assert.equal(received[1].artworkId, null);
  assert.equal(received[2].artworkId, 'image.png');
  for (const invalid of [
    null,
    { ...fields, title: 1 },
    { ...fields, providerId: 1 },
    { ...fields, provider: '../invalid' },
    { ...fields, artworkId: 1 },
    { ...fields, systemOverride: '' },
    { ...fields, systemOverride: 'Nintendo Entertainment System' }
  ]) {
    await assert.rejects(invoke(channels.metadataSave, target, invalid), /Invalid/);
  }
  for (const invalid of [
    null,
    { romId: '' },
    { romId: 2 },
    { romId: 'x'.repeat(129) },
    { romId: 'rom\0id' }
  ]) {
    await assert.rejects(invoke(channels.metadataSave, invalid, fields), /Invalid metadata target/);
  }
  assert.equal(received.length, 3);
});

test('artwork IPC resolves the selected provider and forwards arbitrary regions', async () => {
  const artwork: ArtworkProvider = {
    id: 'art',
    name: 'Artwork',
    getCover: async (query) => {
      assert.deepEqual(query, { system: 'nes', title: 'Game', region: undefined, revision: undefined });
      return 'cover.png';
    },
    search: async (query) => {
      assert.deepEqual(query, { system: 'nes', query: 'Game', region: 'Custom Territory' });
      return [{ title: 'Game', artworkId: 'cover.png' }];
    }
  };
  const invoke = metadataIpc({
    metadataProviders: registryOf<MetadataProvider>(),
    artwork: registryOf(artwork),
    repository: { saveMetadata: () => assert.fail('Unexpected metadata save') }
  });
  assert.deepEqual(await invoke(channels.listMetadataProviders), []);
  assert.deepEqual(await invoke(channels.listArtworkProviders), [{ id: 'art', name: 'Artwork' }]);
  assert.equal(await invoke(channels.findArtwork, 'art', { system: 'nes', title: 'Game' }), 'cover.png');
  assert.deepEqual(await invoke(channels.searchCovers, 'art', 'nes', 'Game', 'Custom Territory'), [
    { title: 'Game', artworkId: 'cover.png' }
  ]);
  await assert.rejects(
    invoke(channels.findArtwork, 'missing', { system: 'nes', title: 'Game' }),
    /Unknown artwork provider/
  );
  await assert.rejects(
    invoke(channels.findArtwork, 'art', { system: 'nes', title: 1 }),
    /Invalid artwork search/
  );
  await assert.rejects(invoke(channels.searchCovers, 'art', 'nes', 'Game', 1), /Invalid cover search/);
  await assert.rejects(
    invoke(channels.searchMetadata, 'missing', 'Game', 'nes'),
    /Unknown metadata provider/
  );
  await assert.rejects(invoke(channels.searchMetadata, 'missing', 1, 'nes'), /Invalid metadata search/);
});

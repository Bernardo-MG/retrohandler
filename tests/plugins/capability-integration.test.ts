import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { channels } from '../../src/ipc-channels';
import type { GameMetadata } from '../../src/contracts/metadata';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import { metadataIpc } from '../helpers/metadata-ipc';
import type { MetadataProvider } from '../../src/main/plugins/capabilities/metadata-provider';
import type { ArtworkProvider } from '../../src/main/plugins/capabilities/artwork-provider';
import type { MetadataRepository } from '../../src/main/contracts/persistence';
import type { CoverChoice } from '../../src/contracts/plugins/artwork';

const target = { romId: 'rom' };
const search = { query: 'Game', system: 'nes' };
const candidateId = 'catalogue:game-42';
const artworkId = `${'a'.repeat(64)}.png`;

function metadataProvider(id: string): MetadataProvider {
  return {
    id,
    name: id,
    search: async () => [{ id: candidateId, title: id, released: '', slug: null }],
    getMetadata: async (candidate) =>
      candidate === candidateId
        ? {
            title: id,
            description: '',
            released: '',
            developer: '',
            publisher: '',
            genre: '',
            providerSlug: null
          }
        : null
  };
}

function artworkProvider(id: string): ArtworkProvider {
  return {
    id,
    name: id,
    getCover: async () => (id === 'art-only' ? artworkId : null),
    search: async () => [{ title: id, artworkId }]
  };
}

test('metadata candidate IDs are scoped to their provider', async () => {
  const metadata = new Registry<MetadataProvider>();
  metadata.register(metadataProvider('first'));
  metadata.register(metadataProvider('second'));
  const repository: MetadataRepository = {
    saveMetadata: (romId, input) => {
      assert.equal(input.artworkId, undefined);
      assert.equal(input.systemOverride, undefined);
      return { romId, ...input, artworkId, systemOverride: 'snes' };
    }
  };
  const invoke = metadataIpc({
    metadataProviders: metadata,
    repository,
    artwork: new Registry<ArtworkProvider>()
  });
  for (const id of ['first', 'second']) {
    const [candidate] = await invoke<MetadataCandidate[]>(
      channels.searchMetadata,
      id,
      search.query,
      search.system
    );
    assert.equal(candidate.id, candidateId);
    assert.equal(candidate.title, id);
    const saved = await invoke<GameMetadata>(channels.applyMetadataCandidate, id, target, candidate.id);
    assert.equal(saved.title, id);
    assert.equal(saved.provider, id);
    assert.equal(saved.providerId, candidateId);
    assert.equal(saved.artworkId, artworkId);
    assert.equal(saved.systemOverride, 'snes');
  }
  await assert.rejects(
    invoke(channels.applyMetadataCandidate, 'missing', target, candidateId),
    /Unknown metadata provider/
  );
  await assert.rejects(
    invoke(channels.applyMetadataCandidate, 'first', target, ''),
    /Invalid metadata candidate/
  );
  await assert.rejects(invoke(channels.applyMetadataCandidate, 'first', target, 'missing'), /not found/);
});

test('metadata and artwork capabilities are discovered and executed independently', async () => {
  const metadata = new Registry<MetadataProvider>();
  const artwork = new Registry<ArtworkProvider>();
  metadata.register(metadataProvider('combined'));
  artwork.register(artworkProvider('combined'));
  artwork.register(artworkProvider('art-only'));
  const invoke = metadataIpc({
    metadataProviders: metadata,
    artwork,
    repository: { saveMetadata: () => assert.fail('Unexpected metadata save') }
  });
  assert.deepEqual(await invoke(channels.listMetadataProviders), [{ id: 'combined', name: 'combined' }]);
  assert.deepEqual(await invoke(channels.listArtworkProviders), [
    { id: 'combined', name: 'combined' },
    { id: 'art-only', name: 'art-only' }
  ]);
  for (const id of ['combined', 'art-only']) {
    assert.deepEqual(
      await invoke<CoverChoice[]>(channels.searchCovers, id, 'nes', 'Game', 'Custom Territory'),
      [{ title: id, artworkId }]
    );
  }
  assert.equal(await invoke(channels.findArtwork, 'combined', { system: 'nes', title: 'Game' }), null);
  assert.equal(await invoke(channels.findArtwork, 'art-only', { system: 'nes', title: 'Game' }), artworkId);
  await assert.rejects(
    invoke(channels.searchMetadata, 'art-only', 'Game', 'nes'),
    /Unknown metadata provider/
  );
  await assert.rejects(
    invoke(channels.findArtwork, 'missing', { system: 'nes', title: 'Game' }),
    /Unknown artwork provider/
  );
});

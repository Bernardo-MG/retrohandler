import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { channels } from '../../src/contracts/ipc-channels';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import { metadataIpc } from '../helpers/metadata-ipc';
import type { MetadataProvider } from '../../src/main/plugins/capabilities/metadata-provider';
import type { ArtworkProvider } from '../../src/main/plugins/capabilities/artwork-provider';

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
  const invoke = metadataIpc(metadata);
  for (const id of ['first', 'second']) {
    const [candidate] = await invoke<MetadataCandidate[]>(
      channels.searchMetadata,
      id,
      search.query,
      search.system
    );
    assert.equal(candidate.id, candidateId);
    assert.equal(candidate.title, id);
  }
  await assert.rejects(
    invoke(channels.searchMetadata, 'missing', search.query, search.system),
    /Unknown metadata provider/
  );
});

test('metadata and artwork capabilities are discovered and executed independently', async () => {
  const metadata = new Registry<MetadataProvider>();
  const artwork = new Registry<ArtworkProvider>();
  metadata.register(metadataProvider('combined'));
  artwork.register(artworkProvider('combined'));
  artwork.register(artworkProvider('art-only'));
  const invoke = metadataIpc(metadata);
  assert.deepEqual(await invoke(channels.listMetadataProviders), [{ id: 'combined', name: 'combined' }]);
  assert.deepEqual(artwork.identities(), [
    { id: 'combined', name: 'combined' },
    { id: 'art-only', name: 'art-only' }
  ]);
  for (const id of ['combined', 'art-only']) {
    assert.deepEqual(
      await artwork
        .require(id, `Unknown artwork provider: ${id}`)
        .search({ system: 'nes', query: 'Game', region: 'Custom Territory' }),
      [{ title: id, artworkId }]
    );
  }
  await assert.rejects(
    invoke(channels.searchMetadata, 'art-only', 'Game', 'nes'),
    /Unknown metadata provider/
  );
});

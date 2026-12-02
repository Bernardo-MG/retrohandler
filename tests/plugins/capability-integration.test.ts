import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { MetadataService } from '../../src/main/metadata/metadata-service';
import type { MetadataProvider } from '../../src/main/metadata/metadata-provider';
import { ArtworkService } from '../../src/main/metadata/artwork-service';
import type { ArtworkProvider } from '../../src/main/metadata/artwork-provider';
import type { MetadataRepository } from '../../src/main/contracts/persistence';
import {
  listArtworkProviders,
  listExporters,
  listMetadataProviders
} from '../../src/main/plugins/capability-discovery';
import { requirePluginConfiguration } from '../../src/main/plugins/plugin-configuration-access';
import type { PluginConfiguration } from '../../src/main/plugins/plugin-configuration';

const target = { source: '/roms', relativePath: 'game.nes' };
const search = { query: 'Game', system: 'NES' };
const candidateId = 'catalogue:game-42';
const artworkId = `${'a'.repeat(64)}.png`;

function metadataProvider(id: string): MetadataProvider {
  return {
    id,
    name: id,
    search: async () => [{ id: candidateId, title: id, released: '', slug: null }],
    getCandidate: async (candidate) =>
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
    findCover: async () => artworkId,
    searchCovers: async () => [{ title: id, artworkId }]
  };
}

test('independent providers can use the same opaque candidate ID without mixing identities', async () => {
  const metadata = new Registry<MetadataProvider>();
  metadata.register(metadataProvider('first'));
  metadata.register(metadataProvider('second'));
  const repository: MetadataRepository = {
    getArtworkId: () => artworkId,
    saveMetadata: (source, relativePath, input) => ({ source, relativePath, ...input })
  };
  const service = new MetadataService(repository, metadata);
  for (const id of ['first', 'second']) {
    const [candidate] = await service.search(id, search);
    assert.equal(candidate.id, candidateId);
    assert.equal(candidate.title, id);
    const saved = await service.applyCandidate(id, target, candidate.id);
    assert.equal(saved.title, id);
    assert.equal(saved.provider, id);
    assert.equal(saved.providerId, candidateId);
    assert.equal(saved.artworkId, artworkId);
    assert.equal(Object.hasOwn(saved, 'systemOverride'), false);
  }
  await assert.rejects(service.search('missing', search), /Unknown metadata provider/);
  await assert.rejects(service.applyCandidate('first', target, ''), /Invalid metadata candidate/);
  await assert.rejects(service.applyCandidate('first', target, 'missing'), /not found/);
});

test('discovery and execution preserve independent capability registries', async () => {
  const metadata = new Registry<MetadataProvider>();
  const artwork = new Registry<ArtworkProvider>();
  const exporters = new Registry<{ id: string; name: string }>();
  const configurations = new Registry<PluginConfiguration>();
  const actions = { list: () => [] };
  assert.deepEqual(listMetadataProviders(metadata, actions), []);
  assert.deepEqual(listArtworkProviders(artwork), []);
  assert.deepEqual(listExporters(exporters, configurations), []);
  metadata.register(metadataProvider('combined'));
  artwork.register(artworkProvider('combined'));
  artwork.register(artworkProvider('art-only'));
  assert.deepEqual(listMetadataProviders(metadata, actions), [{ id: 'combined', name: 'combined' }]);
  assert.deepEqual(listArtworkProviders(artwork), [
    { id: 'combined', name: 'combined' },
    { id: 'art-only', name: 'art-only' }
  ]);
  assert.deepEqual(listExporters(exporters, configurations), []);
  assert.equal(metadata.get('art-only'), undefined);
  assert.equal(exporters.get('combined'), undefined);
  const service = new ArtworkService(artwork);
  const query = { ...search, regionHint: 'USA' };
  assert.equal((await service.searchCovers('combined', query))[0].title, 'combined');
  assert.equal((await service.searchCovers('art-only', query))[0].title, 'art-only');
  assert.equal(await service.findCover('art-only', { system: 'NES', names: ['Game'] }), artworkId);
  await assert.rejects(service.searchCovers('missing', query), /Unknown artwork provider/);
  assert.throws(() => requirePluginConfiguration(configurations, 'art-only'), /no editable configuration/);
});

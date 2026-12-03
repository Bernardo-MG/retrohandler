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
import type { PluginConfiguration } from '../../src/main/plugins/configuration/plugin-configuration';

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
    saveMetadata: (source, relativePath, input) => {
      assert.equal(input.artworkId, undefined);
      assert.equal(input.systemOverride, undefined);
      return { source, relativePath, ...input, artworkId, systemOverride: 'SNES' };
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
    assert.equal(saved.systemOverride, 'SNES');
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

test('discovery and execution preserve independent capability registries', async () => {
  const metadata = new Registry<MetadataProvider>();
  const artwork = new Registry<ArtworkProvider>();
  const exporters = new Registry<{ id: string; name: string }>();
  const configurations = new Registry<PluginConfiguration>();
  assert.deepEqual(metadata.identities(), []);
  assert.deepEqual(artwork.identities(), []);
  assert.deepEqual(exporters.identities(), []);
  metadata.register(metadataProvider('combined'));
  artwork.register(artworkProvider('combined'));
  artwork.register(artworkProvider('art-only'));
  assert.deepEqual(metadata.identities(), [{ id: 'combined', name: 'combined' }]);
  assert.deepEqual(artwork.identities(), [
    { id: 'combined', name: 'combined' },
    { id: 'art-only', name: 'art-only' }
  ]);
  assert.deepEqual(exporters.identities(), []);
  assert.equal(metadata.get('art-only'), undefined);
  assert.equal(exporters.get('combined'), undefined);
  const query = { ...search, region: 'Custom Territory' };
  assert.equal((await artwork.require('combined').searchCovers(query))[0].title, 'combined');
  assert.equal((await artwork.require('art-only').searchCovers(query))[0].title, 'art-only');
  assert.equal(await artwork.require('art-only').findCover({ system: 'NES', names: ['Game'] }), artworkId);
  assert.throws(() => artwork.require('missing'), /Unknown registry entry/);
  assert.throws(() => configurations.require('art-only'), /Unknown registry entry/);
});

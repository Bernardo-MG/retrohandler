import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MetadataProvider } from '../../src/main/metadata/metadata-provider';
import type { ArtworkProvider } from '../../src/main/metadata/artwork-provider';
import type { Exporter } from '../../src/main/export/exporter';
import { PluginRegistry } from '../../src/main/plugins';

function metadata(id: string): MetadataProvider {
  return { id, name: 'Metadata', search: () => [], getCandidate: () => null };
}

function artwork(id: string): ArtworkProvider {
  return { id, name: 'Artwork', findCover: async () => null, searchCovers: async () => [] };
}

function exporter(id: string): Exporter {
  return {
    id,
    name: 'Exporter',
    async prepareDraft() {
      throw new Error('Registry must not execute providers.');
    }
  };
}

test('empty registries have no providers and unknown IDs return undefined', () => {
  const registry = new PluginRegistry();
  assert.deepEqual(registry.metadataProviders(), []);
  assert.deepEqual(registry.artworkProviders(), []);
  assert.deepEqual(registry.exporters(), []);
  assert.equal(registry.getMetadataProvider('missing'), undefined);
  assert.equal(registry.getArtworkProvider('missing'), undefined);
  assert.equal(registry.getExporter('missing'), undefined);
});

test('capability registration preserves identity and insertion order', () => {
  const registry = new PluginRegistry();
  const first = metadata('first');
  const second = metadata('second');
  const covers = artwork('covers');
  const target = exporter('target');
  registry.registerMetadataProvider(first);
  registry.registerMetadataProvider(second);
  registry.registerArtworkProvider(covers);
  registry.registerExporter(target);
  assert.deepEqual(registry.metadataProviders(), [first, second]);
  assert.deepEqual(registry.artworkProviders(), [covers]);
  assert.deepEqual(registry.exporters(), [target]);
  assert.equal(registry.getMetadataProvider('first'), first);
  assert.equal(registry.getArtworkProvider('covers'), covers);
  assert.equal(registry.getExporter('target'), target);
  assert.equal(registry.getMetadataProvider('covers'), undefined);
  assert.equal(registry.getArtworkProvider('target'), undefined);
  assert.equal(registry.getExporter('first'), undefined);
});

test('one instance can implement and register several capabilities', () => {
  const registry = new PluginRegistry();
  const provider: MetadataProvider & ArtworkProvider & Exporter = {
    ...metadata('combined'),
    ...artwork('combined'),
    ...exporter('combined'),
    name: 'Combined'
  };
  registry.registerMetadataProvider(provider);
  registry.registerArtworkProvider(provider);
  registry.registerExporter(provider);
  assert.equal(registry.getMetadataProvider('combined'), provider);
  assert.equal(registry.getArtworkProvider('combined'), provider);
  assert.equal(registry.getExporter('combined'), provider);
});

test('duplicate IDs within a capability are rejected without replacing the original', () => {
  const registry = new PluginRegistry();
  const provider = metadata('same');
  const covers = artwork('same');
  const target = exporter('same');
  registry.registerMetadataProvider(provider);
  registry.registerArtworkProvider(covers);
  registry.registerExporter(target);
  assert.throws(() => registry.registerMetadataProvider(metadata('same')), /Duplicate plugin ID/);
  assert.throws(() => registry.registerArtworkProvider(artwork('same')), /Duplicate plugin ID/);
  assert.throws(() => registry.registerExporter(exporter('same')), /Duplicate plugin ID/);
  assert.equal(registry.getMetadataProvider('same'), provider);
  assert.equal(registry.getArtworkProvider('same'), covers);
  assert.equal(registry.getExporter('same'), target);
});

test('invalid identities are rejected and registries and discovery results are independent', () => {
  const registry = new PluginRegistry();
  const other = new PluginRegistry();
  for (const id of ['', '../escape', 'Uppercase', 'a'.repeat(65)]) {
    assert.throws(() => registry.registerMetadataProvider(metadata(id)), /Invalid plugin identity/);
  }
  assert.throws(
    () => registry.registerArtworkProvider({ ...artwork('valid'), name: ' ' }),
    /Invalid plugin identity/
  );
  const provider = metadata('valid');
  registry.registerMetadataProvider(provider);
  const list = registry.metadataProviders();
  registry.registerMetadataProvider(metadata('later'));
  assert.deepEqual(list, [provider]);
  assert.deepEqual(other.metadataProviders(), []);
});

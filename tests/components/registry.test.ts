import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import type { MetadataProvider } from '../../src/main/metadata/metadata-provider';
import type { ArtworkProvider } from '../../src/main/metadata/artwork-provider';
import type { Exporter } from '../../src/main/export/exporter';

test('registry lookup, ordering, duplicate rejection and snapshots', () => {
  const registry = new Registry<{ id: string; name: string }>();
  assert.deepEqual(registry.list(), []);
  assert.equal(registry.get('missing'), undefined);
  const first = { id: 'first', name: 'First' };
  registry.register(first);
  const snapshot = registry.list();
  const second = { id: 'second', name: 'Second' };
  registry.register(second);
  assert.deepEqual(snapshot, [first]);
  assert.deepEqual(registry.list(), [first, second]);
  assert.throws(() => registry.register({ ...first }), /Duplicate registry ID/);
  assert.equal(registry.get('first'), first);
});

test('registry rejects invalid identities', () => {
  const registry = new Registry<{ id: string; name: string }>();
  for (const id of ['', '../escape', 'Uppercase', 'a'.repeat(65)]) {
    assert.throws(() => registry.register({ id, name: 'Valid' }), /Invalid registry identity/);
  }
  assert.throws(() => registry.register({ id: 'valid', name: ' ' }), /Invalid registry identity/);
});

test('one instance can register independently in multiple capability registries', () => {
  const metadata = new Registry<MetadataProvider>();
  const artwork = new Registry<ArtworkProvider>();
  const exporters = new Registry<Exporter>();
  const combined: MetadataProvider & ArtworkProvider & Exporter = {
    id: 'combined',
    name: 'Combined',
    search: async () => [],
    getCandidate: async () => null,
    findCover: async () => null,
    searchCovers: async () => [],
    prepareDraft: async () => {
      throw new Error('Not called');
    }
  };
  metadata.register(combined);
  assert.equal(artwork.get(combined.id), undefined);
  artwork.register(combined);
  exporters.register(combined);
  assert.equal(metadata.get(combined.id), combined);
  assert.equal(artwork.get(combined.id), combined);
  assert.equal(exporters.get(combined.id), combined);
});

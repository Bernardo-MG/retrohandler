import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import type {
  CatalogueOperationControl,
  MetadataCatalogueProvider
} from '../../src/main/plugins/capabilities/metadata-catalogue-provider';

function control(signal = new AbortController().signal): CatalogueOperationControl {
  return { signal, reportProgress: () => {} };
}

function provider(id: string): MetadataCatalogueProvider {
  return {
    id,
    name: id,
    fileFormat: { name: 'XML', extensions: ['xml'] },
    download: async () => ({ count: id === 'first' ? 1 : 2 }),
    importFile: async () => ({ count: 3 })
  };
}

test('catalogue execution uses its own registry and rejects unknown providers', async () => {
  const registry = new Registry<MetadataCatalogueProvider>();
  const first = provider('first');
  registry.register(first);
  registry.register(provider('second'));
  assert.equal((await registry.require('first').download(control())).count, 1);
  assert.equal((await registry.require('second').download(control())).count, 2);
  assert.throws(() => registry.require('missing'), /Unknown registry entry/);
  assert.throws(() => registry.require('constructor'), /Unknown registry entry/);
  assert.throws(() => registry.register(first), /Duplicate registry ID/);
  assert.throws(() => registry.register(provider('../unsafe')), /Invalid registry identity/);
});

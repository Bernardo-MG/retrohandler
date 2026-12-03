import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogueProgress } from '../../src/contracts/plugins/metadata-catalogue';
import { Registry } from '../../src/main/components/registry';
import type {
  CatalogueOperationControl,
  MetadataCatalogueProvider
} from '../../src/main/metadata/metadata-catalogue-provider';
import { LaunchBoxCatalogueOperations } from '../../src/main/plugins/launchbox/launchbox-catalogue-operations';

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

test('LaunchBox reports structured catalogue progress, counts and supported file format', async () => {
  const progress: CatalogueProgress[] = [];
  const signal = new AbortController().signal;
  let imports = 0;
  const registry = new Registry<MetadataCatalogueProvider>();
  registry.register(
    new LaunchBoxCatalogueOperations('launchbox', 'LaunchBox', {
      download: async (options) => {
        assert.equal(options?.signal, signal);
        options?.onProgress?.({ phase: 'download', processed: 0, total: null });
        options?.onProgress?.({ phase: 'download', processed: 1048576, total: 2097152 });
        options?.onProgress?.({ phase: 'extract', processed: 524288, total: null });
        return 42;
      },
      importFile: async (file, options) => {
        imports++;
        assert.equal(file, '/local/Metadata.xml');
        assert.equal(options?.signal, signal);
        options?.onProgress?.(42);
        return 42;
      }
    })
  );
  const base = { ...control(signal), reportProgress: (update: CatalogueProgress) => progress.push(update) };
  const catalogue = registry.require('launchbox');
  assert.equal(catalogue.id, 'launchbox');
  assert.equal(catalogue.name, 'LaunchBox');
  assert.deepEqual(catalogue.fileFormat, { name: 'LaunchBox Metadata XML', extensions: ['xml'] });
  assert.deepEqual(await catalogue.download(base), {
    count: 42
  });
  assert.equal(imports, 0);
  assert.deepEqual(await catalogue.importFile('/local/Metadata.xml', base), {
    count: 42
  });
  assert.equal(imports, 1);
  assert.deepEqual(progress, [
    { phase: 'download', processed: 0, total: null, unit: 'bytes' },
    { phase: 'download', processed: 1048576, total: 2097152, unit: 'bytes' },
    { phase: 'extract', processed: 524288, total: null, unit: 'bytes' },
    { phase: 'import', processed: 42, total: null, unit: 'records' }
  ]);
});

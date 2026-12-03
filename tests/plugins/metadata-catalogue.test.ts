import assert from 'node:assert/strict';
import { test } from 'node:test';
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
    downloadInfo: { label: 'Download', description: 'Download catalogue' },
    importInfo: { label: 'Import', description: 'Import catalogue' },
    fileFormat: { name: 'XML', extensions: ['xml'] },
    download: async () => ({ message: `${id} downloaded` }),
    importFile: async () => ({ message: `${id} imported` })
  };
}

test('catalogue execution uses its own registry and rejects unknown providers', async () => {
  const registry = new Registry<MetadataCatalogueProvider>();
  const first = provider('first');
  registry.register(first);
  registry.register(provider('second'));
  assert.equal((await registry.require('first').download(control())).message, 'first downloaded');
  assert.equal((await registry.require('second').download(control())).message, 'second downloaded');
  assert.throws(() => registry.require('missing'), /Unknown registry entry/);
  assert.throws(() => registry.require('constructor'), /Unknown registry entry/);
  assert.throws(() => registry.register(first), /Duplicate registry ID/);
  assert.throws(() => registry.register(provider('../unsafe')), /Invalid registry identity/);
});

test('LaunchBox owns catalogue progress, completion text and supported file format', async () => {
  const progress: string[] = [];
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
  const base = { ...control(signal), reportProgress: (message: string) => progress.push(message) };
  const catalogue = registry.require('launchbox');
  assert.equal(catalogue.id, 'launchbox');
  assert.equal(catalogue.name, 'LaunchBox');
  assert.equal(catalogue.downloadInfo.label, 'Download / Update LaunchBox Database');
  assert.equal(catalogue.importInfo.label, 'Import LaunchBox Metadata.xml… (manual)');
  assert.deepEqual(catalogue.fileFormat, { name: 'LaunchBox Metadata XML', extensions: ['xml'] });
  assert.deepEqual(await catalogue.download(base), {
    message: '42 LaunchBox games downloaded and imported.'
  });
  assert.equal(imports, 0);
  assert.deepEqual(await catalogue.importFile('/local/Metadata.xml', base), {
    message: '42 LaunchBox games imported.'
  });
  assert.equal(imports, 1);
  assert.deepEqual(progress, [
    'Downloading 0.0 MiB',
    'Downloading 1.0 MiB / 2.0 MiB',
    'Extracting 0.5 MiB',
    'Importing 42 games…'
  ]);
});

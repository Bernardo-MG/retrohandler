import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { MetadataCatalogueService } from '../../src/main/metadata/metadata-catalogue-service';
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

test('catalogue discovery uses its own registry and returns only presentation information', async () => {
  const registry = new Registry<MetadataCatalogueProvider>();
  const service = new MetadataCatalogueService(registry);
  assert.deepEqual(service.list(), []);
  const first = provider('first');
  registry.register(first);
  registry.register(provider('second'));
  assert.deepEqual(service.list(), [
    { id: 'first', name: 'first', download: first.downloadInfo, import: first.importInfo },
    { id: 'second', name: 'second', download: first.downloadInfo, import: first.importInfo }
  ]);
  service.list()[0].download.label = 'Changed';
  service.fileFormat('first').extensions.push('exe');
  assert.equal(service.list()[0].download.label, 'Download');
  assert.deepEqual(service.fileFormat('first'), { name: 'XML', extensions: ['xml'] });
  assert.equal((await service.download('first', control())).message, 'first downloaded');
  assert.equal((await service.download('second', control())).message, 'second downloaded');
  assert.throws(() => service.fileFormat('missing'), /Unknown metadata catalogue provider/);
  await assert.rejects(service.download('missing', control()), /Unknown metadata catalogue provider/);
  await assert.rejects(
    service.importFile('constructor', '/local/Metadata.xml', control()),
    /Unknown metadata catalogue provider/
  );
  assert.throws(() => registry.register(first), /Duplicate registry ID/);
  assert.throws(() => registry.register(provider('../unsafe')), /Invalid registry identity/);
});

test('download and import share per-provider exclusivity and release ownership after failure', async () => {
  const registry = new Registry<MetadataCatalogueProvider>();
  const controller = new AbortController();
  let runs = 0;
  registry.register({
    ...provider('first'),
    async download({ signal }) {
      if (++runs === 1) {
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
        });
      }
      return { message: 'Done' };
    }
  });
  registry.register(provider('second'));
  const service = new MetadataCatalogueService(registry);
  const pending = service.download('first', control(controller.signal));
  await assert.rejects(service.importFile('first', '/local/Metadata.xml', control()), /already running/);
  assert.deepEqual(await service.download('second', control()), { message: 'second downloaded' });
  controller.abort();
  await assert.rejects(pending, /Cancelled/);
  await assert.rejects(service.download('first', control(controller.signal)), /cancelled/i);
  assert.deepEqual(await service.download('first', control()), { message: 'Done' });
  assert.deepEqual(await service.importFile('first', '/local/Metadata.xml', control()), {
    message: 'first imported'
  });
});

test('catalogue imports require supplied input and reject cancellation before execution', async () => {
  const registry = new Registry<MetadataCatalogueProvider>();
  let imports = 0;
  registry.register({
    ...provider('first'),
    async importFile(file, operation) {
      assert.equal(file, '/local/Metadata.xml');
      assert.equal(operation.signal.aborted, false);
      imports++;
      return { message: 'Imported' };
    }
  });
  const service = new MetadataCatalogueService(registry);
  for (const file of ['', '  ', 'invalid\0file']) {
    await assert.rejects(service.importFile('first', file, control()), /valid catalogue input file/);
  }
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    service.importFile('first', '/local/Metadata.xml', control(controller.signal)),
    /cancelled/i
  );
  assert.equal(imports, 0);
  assert.deepEqual(await service.importFile('first', '/local/Metadata.xml', control()), {
    message: 'Imported'
  });
  assert.equal(imports, 1);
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
  const service = new MetadataCatalogueService(registry);
  const base = { ...control(signal), reportProgress: (message: string) => progress.push(message) };
  assert.equal(service.list()[0].id, 'launchbox');
  assert.equal(service.list()[0].name, 'LaunchBox');
  assert.equal(service.list()[0].download.label, 'Download / Update LaunchBox Database');
  assert.equal(service.list()[0].import.label, 'Import LaunchBox Metadata.xml… (manual)');
  assert.deepEqual(service.fileFormat('launchbox'), { name: 'LaunchBox Metadata XML', extensions: ['xml'] });
  assert.deepEqual(await service.download('launchbox', base), {
    message: '42 LaunchBox games downloaded and imported.'
  });
  assert.equal(imports, 0);
  assert.deepEqual(await service.importFile('launchbox', '/local/Metadata.xml', base), {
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

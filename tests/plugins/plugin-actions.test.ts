import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { PluginActionService, type OperationControl } from '../../src/main/plugins/plugin-action-service';
import { PluginManagementService } from '../../src/main/plugins/plugin-management-service';
import { LaunchBoxCatalogueOperations } from '../../src/main/plugins/launchbox/launchbox-catalogue-operations';

function control(signal = new AbortController().signal): OperationControl {
  return { signal, reportProgress: () => {} };
}

const info = { id: 'refresh', label: 'Refresh catalogue', description: 'Refresh the local index.' };
const direct = { ...info, input: 'none' } as const;

test('registered plugin actions are discovered without exposing executable handlers', async () => {
  const actions = new PluginActionService();
  actions.register('first', [{ ...direct, run: async () => ({ message: 'First' }) }]);
  actions.register('second', [{ ...direct, run: async () => ({ message: 'Second' }) }]);
  const metadata = new Registry<{ id: string; name: string }>();
  const artwork = new Registry<{ id: string; name: string }>();
  const exporters = new Registry<{ id: string; name: string }>();
  metadata.register({ id: 'first', name: 'First' });
  metadata.register({ id: 'second', name: 'Second' });
  artwork.register({ id: 'first', name: 'First' });
  exporters.register({ id: 'third', name: 'Third' });
  const service = new PluginManagementService({ metadata, artwork, export: exporters }, {}, actions);
  assert.deepEqual(service.list(), [
    {
      id: 'first',
      name: 'First',
      capabilities: ['metadata', 'artwork'],
      configurable: false,
      actions: [info]
    },
    { id: 'second', name: 'Second', capabilities: ['metadata'], configurable: false, actions: [info] },
    { id: 'third', name: 'Third', capabilities: ['export'], configurable: false }
  ]);
  const advertised = service.list()[0].actions!;
  advertised[0].label = 'Changed';
  assert.deepEqual(actions.list('first'), [info]);
  assert.equal(await actions.run('first', 'refresh', control()).then((result) => result?.message), 'First');
  assert.equal(await actions.run('second', 'refresh', control()).then((result) => result?.message), 'Second');
  await assert.rejects(actions.run('third', 'refresh', control()), /Unknown plugin action/);
  await assert.rejects(actions.run('first', 'constructor', control()), /Unknown plugin action/);
  assert.throws(() => actions.register('first', []), /duplicate/);
  assert.throws(() => actions.register('../unsafe', []), /Invalid/);
  const action = { ...direct, run: async () => null };
  assert.throws(() => actions.register('invalid', [action, action]), /duplicate/);
  assert.throws(() => actions.register('invalid', [{ ...action, id: '../unsafe' }]), /Invalid/);
  assert.throws(() => actions.register('invalid', [{ ...action, label: '' }]), /Invalid/);
});

test('actions are exclusive per plugin, cancellable, and release ownership after failure', async () => {
  const actions = new PluginActionService();
  const controller = new AbortController();
  let runs = 0;
  actions.register('first', [
    {
      ...direct,
      async run({ signal }: OperationControl) {
        if (++runs === 1) {
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
          });
        }
        return { message: 'Done' };
      }
    },
    { ...direct, id: 'other', run: async () => null }
  ]);
  actions.register('second', [{ ...direct, run: async () => ({ message: 'Independent' }) }]);
  const pending = actions.run('first', 'refresh', control(controller.signal));
  await assert.rejects(actions.run('first', 'other', control()), /already running/);
  assert.deepEqual(await actions.run('second', 'refresh', control()), { message: 'Independent' });
  controller.abort();
  await assert.rejects(pending, /Cancelled/);
  await assert.rejects(actions.run('first', 'refresh', control(controller.signal)), /cancelled/);
  assert.deepEqual(await actions.run('first', 'refresh', control()), { message: 'Done' });
  assert.equal(await actions.run('first', 'other', control()), null);
});

test('LaunchBox actions own progress, completion text and the supported file format', async () => {
  const progress: string[] = [];
  const signal = new AbortController().signal;
  let imports = 0;
  const actions = new PluginActionService();
  actions.register(
    'launchbox',
    new LaunchBoxCatalogueOperations({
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
    }).catalogueActions()
  );
  const base = { ...control(signal), reportProgress: (message: string) => progress.push(message) };
  assert.deepEqual(await actions.run('launchbox', 'download', base), {
    message: '42 LaunchBox games downloaded and imported.'
  });
  assert.deepEqual(actions.requiredFileFormat('launchbox', 'import'), {
    name: 'LaunchBox Metadata XML',
    extensions: ['xml']
  });
  assert.equal(actions.requiredFileFormat('launchbox', 'download'), null);
  assert.equal(imports, 0);
  assert.deepEqual(await actions.run('launchbox', 'import', base, '/local/Metadata.xml'), {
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

test('file operations require supplied input and reject invalid or unexpected files', async () => {
  const actions = new PluginActionService();
  const controller = new AbortController();
  let imports = 0;
  actions.register('first', [
    { ...direct, run: async () => ({ message: 'Done' }) },
    {
      ...info,
      id: 'import',
      input: 'file',
      fileFormat: { name: 'XML', extensions: ['xml'] },
      run: async (file, operation) => {
        assert.equal(file, '/local/Metadata.xml');
        assert.equal(operation.signal.aborted, false);
        imports++;
        return { message: 'Imported' };
      }
    }
  ]);
  assert.throws(() => actions.requiredFileFormat('first', 'missing'), /Unknown plugin action/);
  assert.equal(actions.requiredFileFormat('first', 'refresh'), null);
  const format = actions.requiredFileFormat('first', 'import')!;
  format.extensions.push('exe');
  assert.deepEqual(actions.requiredFileFormat('first', 'import'), { name: 'XML', extensions: ['xml'] });
  for (const file of [undefined, '', '  ', 'invalid\0file']) {
    await assert.rejects(actions.run('first', 'import', control(), file), /valid input file is required/);
  }
  await assert.rejects(
    actions.run('first', 'refresh', control(), '/local/Metadata.xml'),
    /does not accept a file/
  );
  controller.abort();
  await assert.rejects(
    actions.run('first', 'import', control(controller.signal), '/local/Metadata.xml'),
    /cancelled/
  );
  assert.equal(imports, 0);
  assert.deepEqual(await actions.run('first', 'import', control(), '/local/Metadata.xml'), {
    message: 'Imported'
  });
  assert.equal(imports, 1);
  assert.deepEqual(await actions.run('first', 'refresh', control()), { message: 'Done' });
});

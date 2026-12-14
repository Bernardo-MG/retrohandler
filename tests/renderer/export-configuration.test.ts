import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MappingConfigurationSnapshot } from '../../src/contracts/plugins/configuration';
import { ExportConfigurationController } from '../../src/renderer/features/export/ExportConfigurationController';

const signal = () => new AbortController().signal;
const configurations = async () => [
  { id: 'first', name: 'First' },
  { id: 'second', name: 'Second' }
];
function snapshot(pluginId: string, warning: string | null = null): MappingConfigurationSnapshot {
  return { pluginId, kind: 'string', label: 'Mapping', mappings: { nes: pluginId }, warning };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('exporters without configuration do not require a configuration IPC call', async () => {
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: configurations,
    getPluginConfiguration: async () => assert.fail('Unexpected configuration request')
  });
  await controller.load('', signal());
  assert.equal(controller.getSnapshot().status, 'idle');
  await controller.load('plain', signal());
  assert.deepEqual(controller.getSnapshot(), {
    exporterId: 'plain',
    status: 'ready',
    mappings: {},
    warning: null,
    error: ''
  });
});

test('configuration errors are explicit and a successful retry exposes mappings and warnings', async () => {
  let failing = true;
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: configurations,
    getPluginConfiguration: async (id) => {
      if (failing) {
        throw new Error('offline');
      }
      return { ...snapshot(id, 'Read-only defaults'), mappings: { nes: 'nes', aliases: ['a', 'b'] } };
    }
  });
  await controller.load('first', signal());
  assert.equal(controller.getSnapshot().status, 'error');
  assert.match(controller.getSnapshot().error, /offline/);
  assert.deepEqual(controller.getSnapshot().mappings, {});
  failing = false;
  await controller.load('first', signal());
  assert.equal(controller.getSnapshot().status, 'ready');
  assert.deepEqual(controller.getSnapshot().mappings, { nes: 'nes' });
  assert.equal(controller.getSnapshot().warning, 'Read-only defaults');
  assert.equal(controller.getSnapshot().error, '');
});

test('a configuration belonging to a different exporter cannot become ready', async () => {
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: configurations,
    getPluginConfiguration: async () => snapshot('other')
  });
  await controller.load('first', signal());
  assert.equal(controller.getSnapshot().status, 'error');
  assert.match(controller.getSnapshot().error, /does not match/);
});

test('switching away and back discards older configuration responses and errors', async () => {
  const first = deferred<MappingConfigurationSnapshot>();
  const second = deferred<MappingConfigurationSnapshot>();
  const third = deferred<MappingConfigurationSnapshot>();
  const requests = [first, second, third];
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: configurations,
    getPluginConfiguration: () => requests.shift()!.promise
  });
  const a = controller.load('first', signal());
  await Promise.resolve();
  const b = controller.load('second', signal());
  await Promise.resolve();
  const c = controller.load('first', signal());
  await Promise.resolve();
  assert.equal(controller.getSnapshot().status, 'loading');
  first.resolve(snapshot('first', 'stale'));
  second.reject(new Error('stale failure'));
  await Promise.all([a, b]);
  assert.equal(controller.getSnapshot().status, 'loading');
  assert.equal(controller.getSnapshot().error, '');
  third.resolve(snapshot('first'));
  await c;
  assert.equal(controller.getSnapshot().status, 'ready');
  assert.equal(controller.getSnapshot().warning, null);
});

test('aborted loads cannot replace current configuration state', async () => {
  const pending = deferred<MappingConfigurationSnapshot>();
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: configurations,
    getPluginConfiguration: () => pending.promise
  });
  const request = new AbortController();
  const old = controller.load('first', request.signal);
  await Promise.resolve();
  request.abort();
  await controller.load('plain', signal());
  pending.resolve(snapshot('first'));
  await old;
  const current = controller.getSnapshot();
  await controller.load('first', request.signal);
  assert.equal(controller.getSnapshot(), current);
  assert.equal(current.exporterId, 'plain');
  assert.equal(current.status, 'ready');
});

test('failed configuration discovery blocks readiness until a successful retry', async () => {
  let failing = true;
  let reads = 0;
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: async () => {
      if (failing) {
        throw new Error('Discovery failed');
      }
      return [{ id: 'first', name: 'First' }];
    },
    getPluginConfiguration: async (id) => {
      reads++;
      return snapshot(id);
    }
  });
  await controller.load('first', signal());
  assert.equal(controller.getSnapshot().status, 'error');
  assert.match(controller.getSnapshot().error, /Discovery failed/);
  assert.equal(reads, 0);
  failing = false;
  await controller.load('first', signal());
  assert.equal(controller.getSnapshot().status, 'ready');
  assert.equal(reads, 1);
});

test('superseded discovery cannot trigger a configuration read', async () => {
  const pending = deferred<{ id: string; name: string }[]>();
  let calls = 0;
  const controller = new ExportConfigurationController({
    savePluginConfiguration: async () => assert.fail('Unexpected configuration save'),
    resetPluginConfiguration: async () => assert.fail('Unexpected configuration reset'),
    listPluginConfigurations: () => (++calls === 1 ? pending.promise : Promise.resolve([])),
    getPluginConfiguration: async () => assert.fail('Unexpected configuration request')
  });
  const old = controller.load('first', signal());
  await controller.load('plain', signal());
  pending.resolve([{ id: 'first', name: 'First' }]);
  await old;
  assert.equal(controller.getSnapshot().exporterId, 'plain');
  assert.equal(controller.getSnapshot().status, 'ready');
});

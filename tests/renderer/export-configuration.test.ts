import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MappingConfigurationSnapshot } from '../../src/contracts/plugins/contracts';
import { ExportConfigurationController } from '../../src/renderer/features/export/ExportConfigurationController';

const signal = () => new AbortController().signal;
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
    getPluginConfiguration: async () => assert.fail('Unexpected configuration request')
  });
  await controller.load('', false, signal());
  assert.equal(controller.getSnapshot().status, 'idle');
  await controller.load('plain', false, signal());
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
    getPluginConfiguration: async (id) => {
      if (failing) {
        throw new Error('offline');
      }
      return { ...snapshot(id, 'Read-only defaults'), mappings: { nes: 'nes', aliases: ['a', 'b'] } };
    }
  });
  await controller.load('first', true, signal());
  assert.equal(controller.getSnapshot().status, 'error');
  assert.match(controller.getSnapshot().error, /offline/);
  assert.deepEqual(controller.getSnapshot().mappings, {});
  failing = false;
  await controller.load('first', true, signal());
  assert.equal(controller.getSnapshot().status, 'ready');
  assert.deepEqual(controller.getSnapshot().mappings, { nes: 'nes' });
  assert.equal(controller.getSnapshot().warning, 'Read-only defaults');
  assert.equal(controller.getSnapshot().error, '');
});

test('a configuration belonging to a different exporter cannot become ready', async () => {
  const controller = new ExportConfigurationController({
    getPluginConfiguration: async () => snapshot('other')
  });
  await controller.load('first', true, signal());
  assert.equal(controller.getSnapshot().status, 'error');
  assert.match(controller.getSnapshot().error, /does not match/);
});

test('switching away and back discards older configuration responses and errors', async () => {
  const first = deferred<MappingConfigurationSnapshot>();
  const second = deferred<MappingConfigurationSnapshot>();
  const third = deferred<MappingConfigurationSnapshot>();
  const requests = [first, second, third];
  const controller = new ExportConfigurationController({
    getPluginConfiguration: () => requests.shift()!.promise
  });
  const a = controller.load('first', true, signal());
  const b = controller.load('second', true, signal());
  const c = controller.load('first', true, signal());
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
  const controller = new ExportConfigurationController({ getPluginConfiguration: () => pending.promise });
  const request = new AbortController();
  const old = controller.load('first', true, request.signal);
  request.abort();
  await controller.load('plain', false, signal());
  pending.resolve(snapshot('first'));
  await old;
  const current = controller.getSnapshot();
  await controller.load('first', true, request.signal);
  assert.equal(controller.getSnapshot(), current);
  assert.equal(current.exporterId, 'plain');
  assert.equal(current.status, 'ready');
});

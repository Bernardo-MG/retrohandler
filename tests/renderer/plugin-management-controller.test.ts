import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MappingConfigurationSnapshot, PluginMappings } from '../../src/contracts/plugins/configuration';
import type { RegistryIdentity } from '../../src/contracts/registry-identity';
import { PluginManagementController } from '../../src/renderer/features/plugins/PluginManagementController';
import {
  capabilityLabel,
  managedPlugins,
  mappingRows,
  mappingValues
} from '../../src/renderer/features/plugins/plugin-management-model';

type PluginsApi = ConstructorParameters<typeof PluginManagementController>[0];

const metadataProviders: RegistryIdentity[] = [{ id: 'first', name: 'First' }];
const artworkProviders = [{ id: 'third', name: 'Third' }];
const exporters = [{ id: 'second', name: 'Second', configurable: true }];
const configurations = [
  { id: 'first', name: 'First' },
  { id: 'second', name: 'Second' }
];

function snapshot(id: string, mappings?: PluginMappings): MappingConfigurationSnapshot {
  return {
    pluginId: id,
    label: 'Mapping',
    kind: id === 'first' ? 'string-array' : 'string',
    mappings: mappings ?? (id === 'first' ? { nes: ['NES'] } : { nes: 'nes' }),
    warning: null
  };
}

function api(overrides: Partial<PluginsApi> = {}): PluginsApi {
  return {
    listMetadataProviders: async () => metadataProviders,
    listArtworkProviders: async () =>
      artworkProviders.map((provider) => ({ ...provider, artworkTypes: ['boxart'] })),
    listExporters: async () => exporters,
    listPluginConfigurations: async () => configurations,
    getPluginConfiguration: async (id) => snapshot(id),
    savePluginConfiguration: async (id, value) => snapshot(id, value),
    resetPluginConfiguration: async (id) => snapshot(id),
    ...overrides
  };
}

test('management presentation combines capabilities and includes configuration-only registrations', async () => {
  const configurationOnly = { id: 'standalone', name: 'Standalone' };
  const rows = managedPlugins(
    metadataProviders,
    [{ id: 'first', name: 'First artwork' }, ...artworkProviders],
    exporters,
    [...configurations, configurationOnly]
  );
  assert.deepEqual(rows, [
    { id: 'first', name: 'First', capabilities: ['metadata', 'artwork'], configurable: true },
    { id: 'third', name: 'Third', capabilities: ['artwork'], configurable: false },
    { id: 'second', name: 'Second', capabilities: ['export'], configurable: true },
    { id: 'standalone', name: 'Standalone', capabilities: [], configurable: true }
  ]);
  rows[0].capabilities.length = 0;
  assert.equal(managedPlugins(metadataProviders, [], [], [])[0].capabilities.length, 1);
  const controller = new PluginManagementController(
    api({ listPluginConfigurations: async () => [...configurations, configurationOnly] })
  );
  await controller.load();
  await controller.select('standalone');
  assert.equal(controller.getSnapshot().saved?.pluginId, 'standalone');
});

test('mapping editor preserves opaque system IDs and ordered multiline values', () => {
  assert.equal(capabilityLabel('metadata'), 'Metadata provider');
  assert.equal(capabilityLabel('artwork'), 'Artwork provider');
  assert.equal(capabilityLabel('export'), 'Exporter');
  const rows = mappingRows({ custom: ['Platform, Inc.', 'Other'], orphan: [] });
  assert.equal(rows[0].value, 'Platform, Inc.\nOther');
  assert.deepEqual(
    { ...mappingValues(rows, 'string-array') },
    {
      custom: ['Platform, Inc.', 'Other'],
      orphan: []
    }
  );
  const single = [{ key: 0, systemId: ' custom ', value: ' target ' }];
  assert.deepEqual({ ...mappingValues(single, 'string') }, { custom: 'target' });
  assert.throws(() => mappingValues([...single, { ...single[0], key: 1 }], 'string'), /Duplicate system ID/);
  for (const id of ['', '../escape', 'constructor', 'prototype', '__proto__']) {
    assert.throws(() => mappingValues([{ ...single[0], systemId: id }], 'string'), /Invalid system ID/);
  }
  assert.throws(() => mappingValues([{ ...single[0], value: ' ' }], 'string'), /Missing mapping/);
});

test('plugin configuration saves independently, preserves drafts on failure and confirms reset', async () => {
  const saved: { id: string; value: PluginMappings }[] = [];
  let fail = true;
  let resets = 0;
  const controller = new PluginManagementController(
    api({
      savePluginConfiguration: async (id, value) => {
        if (fail) {
          throw new Error('Write failed');
        }
        saved.push({ id, value });
        return snapshot(id, value);
      },
      resetPluginConfiguration: async (id) => {
        resets++;
        return snapshot(id);
      }
    })
  );
  await controller.load();
  assert.equal(controller.getSnapshot().selected, 'first');
  assert.equal(controller.isDirty(), false);
  controller.changeRow(0, { value: 'First\nSecond' });
  controller.add();
  const added = controller.getSnapshot().rows[1];
  controller.changeRow(added.key, { systemId: 'custom', value: 'Custom' });
  assert.equal(controller.isDirty(), true);
  await controller.select('second');
  await controller.load();
  assert.equal(controller.getSnapshot().selected, 'first');
  await controller.save();
  assert.match(controller.getSnapshot().error, /Write failed/);
  assert.equal(controller.isDirty(), true);
  assert.equal(controller.getSnapshot().busy, false);
  fail = false;
  await controller.save();
  assert.deepEqual({ ...saved[0].value }, { nes: ['First', 'Second'], custom: ['Custom'] });
  assert.equal(saved[0].id, 'first');
  assert.equal(controller.isDirty(), false);
  assert.match(controller.getSnapshot().notice, /saved/);
  controller.remove(added.key);
  assert.equal(controller.isDirty(), true);
  controller.discard();
  assert.equal(controller.isDirty(), false);
  await controller.reset();
  assert.equal(resets, 0);
  controller.requestReset();
  controller.cancelReset();
  assert.equal(controller.getSnapshot().confirmReset, false);
  controller.requestReset();
  await controller.reset();
  assert.equal(resets, 1);
  assert.equal(controller.getSnapshot().rows[0].value, 'NES');
  assert.match(controller.getSnapshot().notice, /restored/);
  await controller.select('second');
  assert.equal(controller.getSnapshot().saved?.kind, 'string');
  await controller.select('third');
  assert.equal(controller.getSnapshot().saved, null);
  controller.add();
  assert.deepEqual(controller.getSnapshot().rows, []);
});

test('read-only configurations cannot be changed and invalid drafts never reach IPC', async () => {
  let calls = 0;
  const controller = new PluginManagementController(
    api({
      getPluginConfiguration: async (id) => ({ ...snapshot(id), warning: 'Read-only' }),
      savePluginConfiguration: async (id, value) => {
        calls++;
        return snapshot(id, value);
      }
    })
  );
  await controller.load();
  controller.changeRow(0, { value: 'Changed' });
  controller.remove(0);
  controller.add();
  controller.requestReset();
  await controller.save();
  await controller.reset();
  assert.equal(calls, 0);
  assert.equal(controller.getSnapshot().rows[0].value, 'NES');
  assert.equal(controller.getSnapshot().confirmReset, false);
  const editable = new PluginManagementController(
    api({
      savePluginConfiguration: async (id, value) => {
        calls++;
        return snapshot(id, value);
      }
    })
  );
  await editable.load();
  editable.add();
  await editable.save();
  assert.match(editable.getSnapshot().error, /Invalid system ID/);
  assert.equal(calls, 0);
  assert.equal(editable.isDirty(), true);
  editable.discard();
  assert.equal(editable.getSnapshot().error, '');
});

test('discovery handles missing plugins, lookup errors and aborted requests', async () => {
  const empty = new PluginManagementController(
    api({
      listMetadataProviders: async () => [],
      listArtworkProviders: async () => [],
      listExporters: async () => [],
      listPluginConfigurations: async () => []
    })
  );
  await empty.load();
  assert.equal(empty.getSnapshot().selected, '');
  const failure = new PluginManagementController(
    api({
      listMetadataProviders: async () => {
        throw new Error('Discovery failed');
      }
    })
  );
  await failure.load();
  assert.match(failure.getSnapshot().error, /Discovery failed/);
  assert.equal(failure.getSnapshot().busy, false);
  const selection = new PluginManagementController(
    api({
      getPluginConfiguration: async (id) => {
        if (id === 'second') {
          throw new Error('Lookup failed');
        }
        return snapshot(id);
      }
    })
  );
  await selection.load();
  await selection.select('missing');
  await selection.select('first');
  await selection.select('second');
  assert.match(selection.getSnapshot().error, /Lookup failed/);
  assert.equal(selection.getSnapshot().selected, 'first');
  const request = new AbortController();
  request.abort();
  const aborted = new PluginManagementController(api());
  await aborted.load(request.signal);
  assert.deepEqual(aborted.getSnapshot().plugins, []);
  await aborted.load();
  assert.equal(aborted.getSnapshot().selected, 'first');
});

test('a stale discovery result cannot replace a newer request', async () => {
  let resolve!: (value: RegistryIdentity[]) => void;
  let calls = 0;
  const pending = new Promise<RegistryIdentity[]>((done) => {
    resolve = done;
  });
  const controller = new PluginManagementController(
    api({
      listMetadataProviders: () => (++calls === 1 ? pending : Promise.resolve(metadataProviders))
    })
  );
  const request = new AbortController();
  const first = controller.load(request.signal);
  request.abort();
  await controller.load();
  resolve([]);
  await first;
  assert.equal(controller.getSnapshot().selected, 'first');
  assert.equal(controller.getSnapshot().busy, false);
});

test('plugin selection publishes a consistent snapshot and rejects mismatched configuration', async () => {
  const controller = new PluginManagementController(
    api({
      getPluginConfiguration: async (id) => snapshot(id === 'second' ? 'first' : id)
    })
  );
  const unsubscribe = controller.subscribe(() => {
    const state = controller.getSnapshot();
    if (state.saved) assert.equal(state.saved.pluginId, state.selected);
  });
  await controller.load();
  await controller.select('second');
  assert.equal(controller.getSnapshot().selected, 'first');
  assert.match(controller.getSnapshot().error, /does not match/);
  await controller.select('third');
  assert.equal(controller.getSnapshot().selected, 'third');
  assert.equal(controller.getSnapshot().saved, null);
  unsubscribe();
});

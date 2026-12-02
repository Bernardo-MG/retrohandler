import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import {
  listArtworkProviders,
  listExporters,
  listMetadataProviders
} from '../../src/main/plugins/capability-discovery';
import {
  listPluginConfigurations,
  requirePluginConfiguration
} from '../../src/main/plugins/plugin-configuration-access';
import { mappingRecord } from '../../src/main/components/validation/mapping-record';
import { PluginConfigurationStore } from '../../src/main/plugins/plugin-configuration-store';
import { MappingConfiguration, type PluginConfiguration } from '../../src/main/plugins/plugin-configuration';

type Named = { id: string; name: string };

function registries() {
  return { metadata: new Registry<Named>(), artwork: new Registry<Named>(), export: new Registry<Named>() };
}

function validateSingleMapping(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error('Invalid mapping.');
    }
    return entry.trim();
  });
}

function singleStore(file: string) {
  return new PluginConfigurationStore(file, { nes: 'default' }, validateSingleMapping);
}

test('capability discovery preserves independent identities and exposes only relevant information', () => {
  const capabilities = registries();
  const configurations = new Registry<PluginConfiguration>();
  assert.deepEqual(listExporters(capabilities.export, configurations), []);
  assert.deepEqual(listMetadataProviders(capabilities.metadata, { list: () => [] }), []);
  assert.deepEqual(listArtworkProviders(capabilities.artwork), []);
  capabilities.export.register({ id: 'same', name: 'Exporter' });
  capabilities.metadata.register({ id: 'same', name: 'Metadata provider' });
  capabilities.artwork.register({ id: 'same', name: 'Artwork provider' });
  const actions = {
    list(id: string) {
      assert.equal(id, 'same');
      return [{ id: 'import', label: 'Import', description: 'Import metadata' }];
    }
  };
  assert.deepEqual(listExporters(capabilities.export, configurations), [
    { id: 'same', name: 'Exporter', configurable: false }
  ]);
  assert.deepEqual(listMetadataProviders(capabilities.metadata, actions), [
    { id: 'same', name: 'Metadata provider', actions: actions.list('same') }
  ]);
  assert.deepEqual(listMetadataProviders(capabilities.metadata, { list: () => [] }), [
    { id: 'same', name: 'Metadata provider' }
  ]);
  assert.deepEqual(listArtworkProviders(capabilities.artwork), [{ id: 'same', name: 'Artwork provider' }]);
  assert.throws(() => requirePluginConfiguration(configurations, 'same'), /no editable configuration/);
  assert.throws(() => requirePluginConfiguration(configurations, '../escape'), /no editable configuration/);
});

test('configuration saves and resets use only the selected registered plugin store', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-management-'));
  try {
    const exporters = new Registry<Named>();
    exporters.register({ id: 'second', name: 'Second exporter' });
    const firstFile = path.join(directory, 'first.json');
    const secondFile = path.join(directory, 'second.json');
    const first = singleStore(firstFile);
    const second = singleStore(secondFile);
    const configurations = new Registry<PluginConfiguration>();
    configurations.register(
      new MappingConfiguration('first', 'First', 'single', 'First mapping', first, validateSingleMapping)
    );
    configurations.register(
      new MappingConfiguration('second', 'Second', 'single', 'Second mapping', second, validateSingleMapping)
    );
    assert.deepEqual(listPluginConfigurations(configurations), [
      { id: 'first', name: 'First' },
      { id: 'second', name: 'Second' }
    ]);
    assert.deepEqual(listExporters(exporters, configurations), [
      { id: 'second', name: 'Second exporter', configurable: true }
    ]);
    const selected = requirePluginConfiguration(configurations, 'first');
    assert.equal(selected.snapshot().mappings.nes, 'default');
    assert.equal(selected.snapshot().label, 'First mapping');
    assert.equal(selected.snapshot().kind, 'single');
    assert.equal(selected.snapshot().pluginId, 'first');
    assert.equal(selected.snapshot().warning, null);
    assert.throws(() => requirePluginConfiguration(configurations, 'orphan').save({ nes: 'wrong' }), /no editable configuration/);
    assert.equal(selected.save({ nes: ' changed ' }).mappings.nes, 'changed');
    assert.equal(first.snapshot().nes, 'changed');
    assert.equal(second.snapshot().nes, 'default');
    assert.equal(singleStore(firstFile).snapshot().nes, 'changed');
    assert.throws(() => selected.save({ nes: ['invalid'] }), /Invalid mapping/);
    assert.throws(() => selected.save(JSON.parse('{"__proto__":"bad"}')), /Invalid/);
    assert.equal(first.snapshot().nes, 'changed');
    assert.equal(selected.reset().mappings.nes, 'default');
    assert.equal(singleStore(firstFile).snapshot().nes, 'default');
    assert.throws(() => readFileSync(secondFile), { code: 'ENOENT' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('configuration access never reads capability registries', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-independent-config-'));
  try {
    const configurations = new Registry<PluginConfiguration>();
    const store = singleStore(path.join(directory, 'standalone.json'));
    configurations.register(
      new MappingConfiguration('standalone', 'Standalone', 'single', 'Folder', store, validateSingleMapping)
    );
    assert.deepEqual(listPluginConfigurations(configurations), [{ id: 'standalone', name: 'Standalone' }]);
    const selected = requirePluginConfiguration(configurations, 'standalone');
    assert.equal(selected.snapshot().mappings.nes, 'default');
    assert.equal(selected.save({ nes: 'new' }).mappings.nes, 'new');
    assert.equal(selected.reset().mappings.nes, 'default');
    assert.throws(() => requirePluginConfiguration(configurations, 'missing').snapshot(), /no editable configuration/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an unreadable configuration remains read-only and its original contents are preserved', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-warning-'));
  try {
    const file = path.join(directory, 'broken.json');
    writeFileSync(file, '{broken');
    const store = singleStore(file);
    const configurations = new Registry<PluginConfiguration>();
    configurations.register(
      new MappingConfiguration('broken', 'Broken', 'single', 'Folder', store, validateSingleMapping)
    );
    const selected = requirePluginConfiguration(configurations, 'broken');
    assert.match(selected.snapshot().warning ?? '', /Could not load/);
    assert.throws(() => selected.save({ nes: 'new' }), /Could not load/);
    assert.throws(() => selected.reset(), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

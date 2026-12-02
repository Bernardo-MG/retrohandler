import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { PluginManagementService } from '../../src/main/plugins/plugin-management-service';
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

test('capability discovery preserves identities without reading unrelated registries', () => {
  const capabilities = registries();
  capabilities.export.register({ id: 'same', name: 'Exporter' });
  capabilities.metadata.register({ id: 'same', name: 'Metadata provider' });
  capabilities.artwork.register({ id: 'same', name: 'Artwork provider' });
  const actions = {
    list(id: string) {
      assert.equal(id, 'same');
      return [{ id: 'import', label: 'Import', description: 'Import metadata' }];
    }
  };
  const forbidden = {
    get(): never {
      throw new Error('Unrelated registry accessed');
    },
    list(): never {
      throw new Error('Unrelated registry accessed');
    }
  };
  const exporterDiscovery = new PluginManagementService(
    { export: capabilities.export, metadata: forbidden, artwork: forbidden },
    new Registry<PluginConfiguration>(),
    { list: forbidden.list }
  );
  assert.deepEqual(exporterDiscovery.listExporters(), [{ id: 'same', name: 'Exporter', configurable: false }]);
  const metadataDiscovery = new PluginManagementService(
    { export: forbidden, metadata: capabilities.metadata, artwork: forbidden },
    new Registry<PluginConfiguration>(),
    actions
  );
  assert.deepEqual(metadataDiscovery.listMetadataProviders(), [
    { id: 'same', name: 'Metadata provider', actions: actions.list('same') }
  ]);
  const artworkDiscovery = new PluginManagementService(
    { export: forbidden, metadata: forbidden, artwork: capabilities.artwork },
    new Registry<PluginConfiguration>(),
    { list: forbidden.list }
  );
  assert.deepEqual(artworkDiscovery.listArtworkProviders(), [{ id: 'same', name: 'Artwork provider' }]);
});

test('plugin discovery projects independent registries and groups capabilities by ID', () => {
  const capabilities = registries();
  const service = new PluginManagementService(capabilities, new Registry<PluginConfiguration>());
  assert.deepEqual(service.list(), []);
  capabilities.metadata.register({ id: 'combined', name: 'Combined' });
  capabilities.artwork.register({ id: 'combined', name: 'Combined' });
  capabilities.export.register({ id: 'target', name: 'Target' });
  const expected = [
    { id: 'combined', name: 'Combined', capabilities: ['metadata', 'artwork'], configurable: false },
    { id: 'target', name: 'Target', capabilities: ['export'], configurable: false }
  ];
  assert.deepEqual(service.list(), expected);
  service.list()[0].capabilities.length = 0;
  assert.deepEqual(service.list(), expected);
  assert.throws(() => service.getConfiguration('combined'), /no editable configuration/);
  assert.throws(() => service.getConfiguration('missing'), /no editable configuration/);
  assert.throws(() => service.saveConfiguration('../escape', {}), /no editable configuration/);
});

test('configuration saves and resets use only the selected registered plugin store', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-management-'));
  try {
    const capabilities = registries();
    capabilities.metadata.register({ id: 'first', name: 'First' });
    capabilities.artwork.register({ id: 'second', name: 'Second' });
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
    const service = new PluginManagementService(capabilities, configurations);
    assert.deepEqual(
      service.list().map((entry) => [entry.id, entry.configurable]),
      [
        ['first', true],
        ['second', true]
      ]
    );
    assert.deepEqual(service.listMetadataProviders(), [{ id: 'first', name: 'First' }]);
    assert.deepEqual(service.listArtworkProviders(), [{ id: 'second', name: 'Second' }]);
    assert.deepEqual(service.listExporters(), []);
    assert.equal(service.getConfiguration('first').mappings.nes, 'default');
    assert.equal(service.getConfiguration('first').label, 'First mapping');
    assert.equal(service.getConfiguration('first').kind, 'single');
    assert.equal(service.getConfiguration('first').pluginId, 'first');
    assert.equal(service.getConfiguration('first').warning, null);
    assert.throws(() => service.saveConfiguration('orphan', { nes: 'wrong' }), /no editable configuration/);
    assert.equal(service.saveConfiguration('first', { nes: ' changed ' }).mappings.nes, 'changed');
    assert.equal(first.snapshot().nes, 'changed');
    assert.equal(second.snapshot().nes, 'default');
    assert.equal(singleStore(firstFile).snapshot().nes, 'changed');
    assert.throws(() => service.saveConfiguration('first', { nes: ['invalid'] }), /Invalid mapping/);
    assert.throws(() => service.saveConfiguration('first', JSON.parse('{"__proto__":"bad"}')), /Invalid/);
    assert.equal(first.snapshot().nes, 'changed');
    assert.equal(service.resetConfiguration('first').mappings.nes, 'default');
    assert.equal(singleStore(firstFile).snapshot().nes, 'default');
    assert.throws(() => readFileSync(secondFile), { code: 'ENOENT' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('configuration access never reads capability registries', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-independent-config-'));
  try {
    const forbidden = {
      get(): never {
        throw new Error('Capability registry accessed');
      },
      list(): never {
        throw new Error('Capability registry accessed');
      }
    };
    const configurations = new Registry<PluginConfiguration>();
    const store = singleStore(path.join(directory, 'standalone.json'));
    configurations.register(
      new MappingConfiguration('standalone', 'Standalone', 'single', 'Folder', store, validateSingleMapping)
    );
    const service = new PluginManagementService(
      { metadata: forbidden, artwork: forbidden, export: forbidden },
      configurations
    );
    assert.equal(service.getConfiguration('standalone').mappings.nes, 'default');
    assert.equal(service.saveConfiguration('standalone', { nes: 'new' }).mappings.nes, 'new');
    assert.equal(service.resetConfiguration('standalone').mappings.nes, 'default');
    assert.throws(() => service.getConfiguration('missing'), /no editable configuration/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an unreadable configuration remains read-only and its original contents are preserved', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-warning-'));
  try {
    const file = path.join(directory, 'broken.json');
    writeFileSync(file, '{broken');
    const capabilities = registries();
    capabilities.export.register({ id: 'broken', name: 'Broken' });
    const store = singleStore(file);
    const configurations = new Registry<PluginConfiguration>();
    configurations.register(
      new MappingConfiguration('broken', 'Broken', 'single', 'Folder', store, validateSingleMapping)
    );
    const service = new PluginManagementService(capabilities, configurations);
    assert.match(service.getConfiguration('broken').warning ?? '', /Could not load/);
    assert.throws(() => service.saveConfiguration('broken', { nes: 'new' }), /Could not load/);
    assert.throws(() => service.resetConfiguration('broken'), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

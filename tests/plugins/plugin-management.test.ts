import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { JsonConfigurationFile } from '../../src/main/components/filesystem/json-configuration-file';
import { Registry } from '../../src/main/components/registry';
import { MappingConfiguration } from '../../src/main/plugins/configuration/mapping-configuration';
import type { PluginConfiguration } from '../../src/main/plugins/configuration/plugin-configuration';
import type {
  MappingConfigurationSnapshot,
  PluginConfigurationSnapshot
} from '../../src/contracts/plugins/configuration';

type Named = { id: string; name: string };

function registries() {
  return { metadata: new Registry<Named>(), artwork: new Registry<Named>(), export: new Registry<Named>() };
}

function validateSingleMapping(entry: unknown): string {
  if (typeof entry !== 'string' || !entry.trim()) {
    throw new Error('Invalid mapping.');
  }
  return entry.trim();
}

function singleStore(file: string, id = 'first', name = 'First', label = 'First mapping') {
  return new MappingConfiguration(new JsonConfigurationFile(file), {
    id,
    name,
    kind: 'string',
    label,
    defaults: { nes: 'default' },
    validateValue: validateSingleMapping
  });
}

test('capability discovery preserves independent identities and exposes only relevant information', () => {
  const capabilities = registries();
  const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
  assert.deepEqual(capabilities.export.identities(), []);
  assert.deepEqual(capabilities.metadata.identities(), []);
  assert.deepEqual(capabilities.artwork.identities(), []);
  capabilities.export.register({ id: 'same', name: 'Exporter' });
  capabilities.metadata.register({ id: 'same', name: 'Metadata provider' });
  capabilities.artwork.register({ id: 'same', name: 'Artwork provider' });
  assert.deepEqual(capabilities.export.identities(), [{ id: 'same', name: 'Exporter' }]);
  assert.equal(configurations.get('same'), undefined);
  assert.deepEqual(capabilities.metadata.identities(), [{ id: 'same', name: 'Metadata provider' }]);
  assert.deepEqual(capabilities.artwork.identities(), [{ id: 'same', name: 'Artwork provider' }]);
  assert.throws(() => configurations.require('same'), /Unknown registry entry/);
  assert.throws(() => configurations.require('../escape'), /Unknown registry entry/);
});

test('configuration saves and resets use only the selected registered plugin store', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-management-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const exporters = new Registry<Named>();
  exporters.register({ id: 'second', name: 'Second exporter' });
  const firstFile = path.join(directory, 'first.json');
  const secondFile = path.join(directory, 'second.json');
  const first = singleStore(firstFile);
  const second = singleStore(secondFile, 'second', 'Second', 'Second mapping');
  const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
  configurations.register(first);
  configurations.register(second);
  assert.deepEqual(configurations.identities(), [
    { id: 'first', name: 'First' },
    { id: 'second', name: 'Second' }
  ]);
  assert.deepEqual(exporters.identities(), [{ id: 'second', name: 'Second exporter' }]);
  assert.equal(configurations.require('second').id, 'second');
  assert.equal(exporters.get('first'), undefined);
  const selected = configurations.require('first');
  assert.equal(selected.snapshot().mappings.nes, 'default');
  assert.equal(selected.snapshot().label, 'First mapping');
  assert.equal(selected.snapshot().kind, 'string');
  assert.equal(selected.snapshot().pluginId, 'first');
  assert.equal(selected.snapshot().warning, null);
  assert.throws(() => configurations.require('orphan').save({ nes: 'wrong' }), /Unknown registry entry/);
  assert.equal(selected.save({ nes: ' changed ' }).mappings.nes, 'changed');
  assert.equal(first.snapshot().mappings.nes, 'changed');
  assert.equal(second.snapshot().mappings.nes, 'default');
  assert.equal(singleStore(firstFile).snapshot().mappings.nes, 'changed');
  assert.throws(() => selected.save({ nes: ['invalid'] }), /Invalid mapping/);
  assert.throws(() => selected.save(JSON.parse('{"__proto__":"bad"}')), /Invalid/);
  assert.equal(first.snapshot().mappings.nes, 'changed');
  assert.equal(selected.reset().mappings.nes, 'default');
  assert.equal(singleStore(firstFile).snapshot().mappings.nes, 'default');
  assert.throws(() => readFileSync(secondFile), { code: 'ENOENT' });
});

test('configuration-only plugins can be discovered, saved and reset', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-independent-config-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
  const store = singleStore(path.join(directory, 'standalone.json'), 'standalone', 'Standalone', 'Folder');
  configurations.register(store);
  assert.deepEqual(configurations.identities(), [{ id: 'standalone', name: 'Standalone' }]);
  const selected = configurations.require('standalone');
  assert.equal(selected.snapshot().mappings.nes, 'default');
  assert.equal(selected.save({ nes: 'new' }).mappings.nes, 'new');
  assert.equal(selected.reset().mappings.nes, 'default');
  assert.throws(() => configurations.require('missing').snapshot(), /Unknown registry entry/);
});

test('the generic configuration contract accepts non-mapping snapshots', () => {
  interface FlagSnapshot extends PluginConfigurationSnapshot {
    enabled: boolean;
  }
  let enabled = false;
  const snapshot = (): FlagSnapshot => ({ pluginId: 'flag', warning: null, enabled });
  const configuration: PluginConfiguration<FlagSnapshot> = {
    id: 'flag',
    name: 'Flag configuration',
    snapshot,
    save(value) {
      if (typeof value !== 'boolean') {
        throw new Error('Expected a boolean.');
      }
      enabled = value;
      return snapshot();
    },
    reset() {
      enabled = false;
      return snapshot();
    }
  };
  const configurations = new Registry<PluginConfiguration<FlagSnapshot>>();
  configurations.register(configuration);
  assert.deepEqual(configurations.identities(), [{ id: 'flag', name: 'Flag configuration' }]);
  const selected = configurations.require('flag');
  assert.equal(selected.snapshot().enabled, false);
  assert.throws(() => selected.save({ nes: 'nes' }), /Expected a boolean/);
  assert.equal(selected.save(true).enabled, true);
  assert.equal(selected.reset().enabled, false);
  assert.equal('mappings' in selected.snapshot(), false);
});

test('runtime mappings share the immutable editor values and follow configuration changes', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-runtime-mappings-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'mappings.json');
  const store = singleStore(file);
  const original = store.mappings;
  assert.equal(original, store.snapshot().mappings);
  assert.ok(Object.isFrozen(original));
  const saved = store.save({ nes: 'custom' });
  assert.equal(store.mappings, saved.mappings);
  assert.equal(store.mappings.nes, 'custom');
  assert.equal(original.nes, 'default');
  assert.equal(singleStore(file).mappings.nes, 'custom');
  assert.throws(() => store.save({ nes: [] }), /Invalid mapping/);
  assert.equal(store.mappings, saved.mappings);
  const reset = store.reset();
  assert.equal(store.mappings, reset.mappings);
  assert.equal(store.mappings.nes, 'default');
  assert.equal(saved.mappings.nes, 'custom');
});

test('invalid mapping saves leave stored configuration unchanged', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-configuration-validation-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'mappings.json');
  const store = singleStore(file);
  store.save({ nes: ' changed ', snes: 'other' });
  const saved = readFileSync(file, 'utf8');
  assert.throws(() => store.save({ nes: 'valid', snes: ['invalid'] }), /Invalid mapping/);
  assert.deepEqual({ ...store.snapshot().mappings }, { nes: 'changed', snes: 'other' });
  assert.equal(readFileSync(file, 'utf8'), saved);
  assert.deepEqual({ ...singleStore(file).snapshot().mappings }, { nes: 'changed', snes: 'other' });
});

test('oversized mappings are rejected without changing stored configuration', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-config-limit-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'mappings.json');
  const store = new MappingConfiguration(new JsonConfigurationFile(file, 64), {
    id: 'test',
    name: 'Test',
    kind: 'string',
    label: 'Folder',
    defaults: { nes: 'default' },
    validateValue: validateSingleMapping
  });
  store.save({ nes: 'saved' });
  const before = readFileSync(file, 'utf8');
  const mappings = store.mappings;
  assert.throws(() => store.save({ nes: 'a'.repeat(100) }), /size limit/);
  assert.equal(store.mappings, mappings);
  assert.equal(store.snapshot().mappings.nes, 'saved');
  assert.equal(readFileSync(file, 'utf8'), before);
});

test('mapping validation freezes records and rejects unsafe keys and prototypes', (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-mapping-validation-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const configuration = singleStore(path.join(directory, 'mappings.json'));
  const mappings = configuration.save({ nes: ' NES ' }).mappings;
  assert.equal(mappings.nes, 'NES');
  assert.equal(Object.getPrototypeOf(mappings), null);
  assert.ok(Object.isFrozen(mappings));
  for (const value of [null, 1, [], Object.create({ nes: 'NES' }), { constructor: 'NES' }, { NES: 'NES' }]) {
    assert.throws(() => configuration.save(value), /Invalid/);
  }
  assert.deepEqual(configuration.snapshot().mappings, mappings);
});

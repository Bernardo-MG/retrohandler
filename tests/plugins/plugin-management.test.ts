import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { JsonConfigurationFile } from '../../src/main/components/filesystem/json-configuration-file';
import { Registry } from '../../src/main/components/registry';
import { MappingConfiguration } from '../../src/main/plugins/configuration/mapping-configuration';
import { launchBoxConfiguration } from '../../src/main/plugins/implementations/launchbox/launchbox-configuration';
import { libretroConfiguration } from '../../src/main/plugins/implementations/libretro/libretro-configuration';
import { retroPieConfiguration } from '../../src/main/plugins/implementations/retropie/retropie-configuration';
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
  return new MappingConfiguration(
    new JsonConfigurationFile(file),
    {
      id,
      name,
      kind: 'string',
      label,
      defaults: { nes: 'default' },
      validateValue: validateSingleMapping
    }
  );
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

test('configuration saves and resets use only the selected registered plugin store', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-management-'));
  try {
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
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('configuration access never reads capability registries', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-independent-config-'));
  try {
    const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
    const store = singleStore(path.join(directory, 'standalone.json'), 'standalone', 'Standalone', 'Folder');
    configurations.register(store);
    assert.deepEqual(configurations.identities(), [{ id: 'standalone', name: 'Standalone' }]);
    const selected = configurations.require('standalone');
    assert.equal(selected.snapshot().mappings.nes, 'default');
    assert.equal(selected.save({ nes: 'new' }).mappings.nes, 'new');
    assert.equal(selected.reset().mappings.nes, 'default');
    assert.throws(() => configurations.require('missing').snapshot(), /Unknown registry entry/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an unreadable configuration remains read-only and its original contents are preserved', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-warning-'));
  try {
    const file = path.join(directory, 'broken.json');
    writeFileSync(file, '{broken');
    const store = singleStore(file, 'broken', 'Broken', 'Folder');
    const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
    configurations.register(store);
    const selected = configurations.require('broken');
    assert.match(selected.snapshot().warning ?? '', /Could not load/);
    assert.throws(() => selected.save({ nes: 'new' }), /Could not load/);
    assert.throws(() => selected.reset(), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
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

test('mapping configuration kinds describe the stored value types, not the number of systems', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-mapping-kind-'));
  try {
    const file = path.join(directory, 'aliases.json');
    const validate = (entry: unknown): readonly string[] => {
      if (!Array.isArray(entry) || !entry.every((item) => typeof item === 'string')) {
        throw new Error('Expected string array.');
      }
      return Object.freeze([...entry] as string[]);
    };
    const mapping = new MappingConfiguration(
      new JsonConfigurationFile(file),
      {
        id: 'aliases',
        name: 'Aliases',
        kind: 'string-array',
        label: 'Aliases',
        defaults: { nes: ['NES'] },
        validateValue: validate
      }
    );
    assert.equal(mapping.snapshot().kind, 'string-array');
    assert.deepEqual(mapping.save({ nes: ['NES', 'Famicom'] }).mappings.nes, ['NES', 'Famicom']);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { nes: ['NES', 'Famicom'] });
    assert.throws(() => mapping.save({ nes: 'NES' }), /Expected string array/);
    assert.deepEqual(mapping.reset().mappings.nes, ['NES']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('configuration writes validate each entry once and leave state unchanged on invalid input', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-configuration-validation-'));
  try {
    const file = path.join(directory, 'mappings.json');
    let validations = 0;
    const store = new MappingConfiguration(
      new JsonConfigurationFile(file),
      {
        id: 'test',
        name: 'Test',
        kind: 'string',
        label: 'Folder',
        defaults: { nes: 'default' },
        validateValue: (value) => {
          validations++;
          return validateSingleMapping(value);
        }
      }
    );
    validations = 0;
    assert.equal(store.save({ nes: ' changed ' }).mappings.nes, 'changed');
    assert.equal(validations, 1);
    const saved = readFileSync(file, 'utf8');
    assert.throws(() => store.save({ nes: ['invalid'] }), /Invalid mapping/);
    assert.equal(validations, 2);
    assert.equal(store.snapshot().mappings.nes, 'changed');
    assert.equal(readFileSync(file, 'utf8'), saved);
    assert.equal(store.save({ nes: 'direct', snes: 'other' }).mappings.nes, 'direct');
    assert.equal(validations, 4);
    const direct = readFileSync(file, 'utf8');
    assert.throws(() => store.save({ nes: ['invalid'] }), /Invalid mapping/);
    assert.equal(validations, 5);
    assert.equal(store.snapshot().mappings.nes, 'direct');
    assert.equal(readFileSync(file, 'utf8'), direct);
    assert.equal(store.reset().mappings.nes, 'default');
    assert.equal(validations, 6);

    writeFileSync(file, '{broken');
    const readOnly = new MappingConfiguration(
      new JsonConfigurationFile(file),
      {
        id: 'test',
        name: 'Test',
        kind: 'string',
        label: 'Folder',
        defaults: { nes: 'default' },
        validateValue: (value) => {
          validations++;
          return validateSingleMapping(value);
        }
      }
    );
    const before = validations;
    assert.throws(() => readOnly.save({ nes: 'new' }), /Could not load/);
    assert.throws(() => readOnly.reset(), /Could not load/);
    assert.equal(validations, before);
    assert.equal(readFileSync(file, 'utf8'), '{broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an injected configuration file enforces its write limit without changing validated state', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-config-limit-'));
  try {
    const file = path.join(directory, 'mappings.json');
    const store = new MappingConfiguration(
      new JsonConfigurationFile(file, 64),
      {
        id: 'test',
        name: 'Test',
        kind: 'string',
        label: 'Folder',
        defaults: { nes: 'default' },
        validateValue: validateSingleMapping
      }
    );
    store.save({ nes: 'saved' });
    const before = readFileSync(file, 'utf8');
    assert.throws(() => store.save({ nes: 'a'.repeat(100) }), /size limit/);
    assert.equal(store.snapshot().mappings.nes, 'saved');
    assert.equal(readFileSync(file, 'utf8'), before);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('mapping validation freezes records and rejects unsafe keys and prototypes', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-mapping-validation-'));
  try {
    const configuration = singleStore(path.join(directory, 'mappings.json'));
    const mappings = configuration.save({ nes: ' NES ' }).mappings;
    assert.equal(mappings.nes, 'NES');
    assert.equal(Object.getPrototypeOf(mappings), null);
    assert.ok(Object.isFrozen(mappings));
    for (const value of [null, 1, [], Object.create({ nes: 'NES' }), { constructor: 'NES' }, { NES: 'NES' }]) {
      assert.throws(() => configuration.save(value), /Invalid/);
    }
    assert.equal(configuration.snapshot().mappings, mappings);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('concrete mapping configurations validate values and persist independently', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-concrete-configurations-'));
  try {
    const launchBoxFile = new JsonConfigurationFile(path.join(directory, 'launchbox.json'));
    const libretroFile = new JsonConfigurationFile(path.join(directory, 'libretro.json'));
    const retroPieFile = new JsonConfigurationFile(path.join(directory, 'retropie.json'));
    const launchBox = new MappingConfiguration(launchBoxFile, launchBoxConfiguration);
    const libretro = new MappingConfiguration(libretroFile, libretroConfiguration);
    const retroPie = new MappingConfiguration(retroPieFile, retroPieConfiguration);
    const defaults = launchBox.snapshot().mappings.nes;
    assert.deepEqual(defaults, ['Nintendo Entertainment System']);
    assert.ok(Object.isFrozen(defaults));
    assert.throws(() => launchBox.save({ nes: [''] }), /Invalid LaunchBox/);
    assert.throws(() => launchBox.save({ nes: Array(1) }), /Invalid LaunchBox/);
    assert.throws(() => libretro.save({ nes: '../escape' }), /Invalid Libretro/);
    assert.throws(() => retroPie.save({ nes: '../escape' }), /Invalid RetroPie/);
    const aliases = launchBox.save({ nes: [' NES ', 'Famicom'] }).mappings.nes;
    assert.deepEqual(aliases, ['NES', 'Famicom']);
    assert.ok(Object.isFrozen(aliases));
    assert.equal(libretro.save({ nes: ' Nintendo - NES ' }).mappings.nes, 'Nintendo - NES');
    assert.equal(retroPie.save({ nes: ' custom ' }).mappings.nes, 'custom');
    assert.deepEqual(new MappingConfiguration(launchBoxFile, launchBoxConfiguration).snapshot().mappings.nes, aliases);
    assert.equal(new MappingConfiguration(libretroFile, libretroConfiguration).snapshot().mappings.nes, 'Nintendo - NES');
    assert.equal(new MappingConfiguration(retroPieFile, retroPieConfiguration).snapshot().mappings.nes, 'custom');
    assert.deepEqual(launchBox.reset().mappings.nes, defaults);
    assert.equal(retroPie.snapshot().mappings.nes, 'custom');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

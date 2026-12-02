import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { PluginManagementService } from '../../src/main/plugins/plugin-management-service';
import { mappingRecord } from '../../src/main/components/validation/mapping-record';
import { PluginConfigurationStore } from '../../src/main/plugins/plugin-configuration-store';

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

test('plugin discovery projects independent registries and groups capabilities by ID', () => {
  const capabilities = registries();
  const service = new PluginManagementService(capabilities, {});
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
  assert.throws(() => service.getConfiguration('missing'), /Unknown plugin/);
  assert.throws(() => service.saveConfiguration('../escape', {}), /Unknown plugin/);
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
    const service = new PluginManagementService(capabilities, {
      first: { kind: 'single', label: 'First mapping', store: first, validate: validateSingleMapping },
      second: { kind: 'single', label: 'Second mapping', store: second, validate: validateSingleMapping },
      orphan: { kind: 'single', label: 'Orphan mapping', store: second, validate: validateSingleMapping }
    });
    assert.deepEqual(
      service.list().map((entry) => [entry.id, entry.configurable]),
      [
        ['first', true],
        ['second', true]
      ]
    );
    assert.equal(service.getConfiguration('first').mappings.nes, 'default');
    assert.equal(service.getConfiguration('first').label, 'First mapping');
    assert.equal(service.getConfiguration('first').kind, 'single');
    assert.equal(service.getConfiguration('first').pluginId, 'first');
    assert.equal(service.getConfiguration('first').warning, null);
    assert.throws(() => service.saveConfiguration('orphan', { nes: 'wrong' }), /Unknown plugin/);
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

test('an unreadable configuration remains read-only and its original contents are preserved', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-warning-'));
  try {
    const file = path.join(directory, 'broken.json');
    writeFileSync(file, '{broken');
    const capabilities = registries();
    capabilities.export.register({ id: 'broken', name: 'Broken' });
    const store = singleStore(file);
    const service = new PluginManagementService(capabilities, {
      broken: { kind: 'single', label: 'Folder', store, validate: validateSingleMapping }
    });
    assert.match(service.getConfiguration('broken').warning ?? '', /Could not load/);
    assert.throws(() => service.saveConfiguration('broken', { nes: 'new' }), /Could not load/);
    assert.throws(() => service.resetConfiguration('broken'), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

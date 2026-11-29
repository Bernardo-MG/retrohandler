import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { SystemConfigurationStore } from '../../src/main/systems/system-configuration-store';

function fixture(run: (file: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-systems-'));
  try {
    run(path.join(root, 'systems.json'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('system configuration persists edits and restores defaults', () =>
  fixture((file) => {
    const store = new SystemConfigurationStore(file);
    const defaults = store.snapshot().catalogue;
    const changed = {
      ...defaults,
      systems: defaults.systems.map((system) =>
        system.id === 'nes' ? { ...system, name: 'Renamed NES' } : system
      )
    };
    store.save(changed);
    assert.equal(new SystemConfigurationStore(file).catalogue().get('nes')?.name, 'Renamed NES');
    assert.ok(!Object.hasOwn(store.catalogue().get('nes')!, 'enabled'));
    assert.deepEqual(store.reset().catalogue, defaults);
    assert.deepEqual(new SystemConfigurationStore(file).snapshot().catalogue, defaults);
  }));

test('legacy catalogues discard obsolete fields without losing custom system settings', () =>
  fixture((file) => {
    const defaults = new SystemConfigurationStore(file).snapshot().catalogue;
    const legacy = {
      systems: defaults.systems.map((system) =>
        system.id === 'nes' ? { ...system, name: 'Renamed NES', enabled: false } : system
      ),
      additionalFormats: ['.rom', '.iso']
    };
    const original = JSON.stringify(legacy);
    writeFileSync(file, original);
    const store = new SystemConfigurationStore(file);
    assert.equal(store.snapshot().warning, null);
    assert.equal(store.catalogue().get('nes')?.name, 'Renamed NES');
    assert.ok(!Object.hasOwn(store.catalogue().get('nes')!, 'enabled'));
    assert.deepEqual(Object.keys(store.snapshot().catalogue), ['systems']);
    assert.equal(readFileSync(file, 'utf8'), original);
    store.save(store.snapshot().catalogue);
    const persisted = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(persisted), ['systems']);
    assert.ok(persisted.systems.every((system: object) => !Object.hasOwn(system, 'enabled')));
  }));

test('invalid updates leave the active and persisted catalogue unchanged', () =>
  fixture((file) => {
    const store = new SystemConfigurationStore(file);
    store.reset();
    const before = readFileSync(file, 'utf8');
    const snapshot = store.snapshot();
    assert.throws(() => store.save({ systems: {} }), /Invalid system catalogue/);
    assert.deepEqual(store.snapshot(), snapshot);
    assert.equal(readFileSync(file, 'utf8'), before);
  }));

test('malformed configuration is preserved and defaults are available read-only', () =>
  fixture((file) => {
    writeFileSync(file, '{invalid');
    const store = new SystemConfigurationStore(file);
    assert.ok(store.snapshot().warning);
    assert.ok(store.catalogue().get('nes'));
    assert.throws(() => store.reset(), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{invalid');
  }));

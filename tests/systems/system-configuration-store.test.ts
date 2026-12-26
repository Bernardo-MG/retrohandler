import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { JsonConfigurationFile } from '../../src/main/components/filesystem/json-configuration-file';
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
    const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
    const defaults = store.snapshot().catalogue;
    const changed = {
      ...defaults,
      systems: defaults.systems.map((system) =>
        system.id === 'nes' ? { ...system, name: 'Renamed NES' } : system
      )
    };
    store.save(changed);
    assert.equal(
      new SystemConfigurationStore(new JsonConfigurationFile(file)).catalogue().get('nes')?.name,
      'Renamed NES'
    );
    assert.deepEqual(store.reset().catalogue, defaults);
    assert.deepEqual(
      new SystemConfigurationStore(new JsonConfigurationFile(file)).snapshot().catalogue,
      defaults
    );
  }));

test('configuration with unknown fields is preserved and defaults are available read-only', () =>
  fixture((file) => {
    const defaults = new SystemConfigurationStore(new JsonConfigurationFile(file)).snapshot().catalogue;
    for (const invalid of [
      { ...defaults, unexpected: true },
      { systems: defaults.systems.map((system) => ({ ...system, unexpected: true })) }
    ]) {
      const original = JSON.stringify(invalid);
      writeFileSync(file, original);
      const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
      assert.match(store.snapshot().warning ?? '', /Invalid system catalogue/);
      assert.deepEqual(store.snapshot().catalogue, defaults);
      assert.throws(() => store.save(defaults), /Could not load/);
      assert.equal(readFileSync(file, 'utf8'), original);
    }
  }));

test('invalid updates leave the active and persisted catalogue unchanged', () =>
  fixture((file) => {
    const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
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
    const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
    assert.ok(store.snapshot().warning);
    assert.ok(store.catalogue().get('nes'));
    assert.throws(() => store.reset(), /Could not load/);
    assert.equal(readFileSync(file, 'utf8'), '{invalid');
  }));

test('failed system configuration writes preserve the active catalogue and leave no temporary files', () =>
  fixture((file) => {
    const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
    const before = store.snapshot();
    mkdirSync(file);
    const next = {
      ...before.catalogue,
      systems: before.catalogue.systems.map((system) => ({ ...system, name: `${system.name} changed` }))
    };
    assert.throws(() => store.save(next), /not a regular file/);
    assert.deepEqual(store.snapshot(), before);
    assert.deepEqual(readdirSync(path.dirname(file)), ['systems.json']);
  }));

test('referenced systems cannot be removed by save or reset', () =>
  fixture((file) => {
    const store = new SystemConfigurationStore(new JsonConfigurationFile(file));
    const defaults = store.snapshot().catalogue;
    const custom = { id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.rom'] };
    store.save({ systems: [...defaults.systems, custom] });
    const before = store.snapshot();
    const persisted = readFileSync(file, 'utf8');
    assert.throws(() => store.save(defaults, ['custom']), /referenced/);
    assert.throws(() => store.reset(['custom']), /referenced/);
    assert.deepEqual(store.snapshot(), before);
    assert.equal(readFileSync(file, 'utf8'), persisted);
    store.save({ systems: [...defaults.systems, { ...custom, name: 'Renamed' }] }, ['custom']);
    assert.equal(store.catalogue().get('custom')?.name, 'Renamed');
    store.reset([]);
    assert.equal(store.catalogue().get('custom'), undefined);
  }));

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
import { LaunchBoxSearch } from '../../src/main/plugins/implementations/launchbox/launchbox-search';
import { SystemCatalogue } from '../../src/main/systems';
import { mappingValues } from '../../src/renderer/features/plugins/plugin-management-model';

const system = { id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.abc'] };

function fixture(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-plugins-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('configuration entry points do not load provider or persistence implementations', () => {
  for (const module of [
    'launchbox/launchbox-provider',
    'launchbox/launchbox-catalogue-manager',
    'launchbox/launchbox-downloader',
    'launchbox/launchbox-game-reader',
    'launchbox/sqlite-launchbox-repository',
    'launchbox/launchbox-storage',
    'launchbox/launchbox-catalogue-writer',
    'libretro/libretro-provider',
    'retropie/retropie-exporter'
  ]) {
    const filename = require.resolve(`../../src/main/plugins/implementations/${module}`);
    assert.equal(require.cache[filename], undefined);
  }
});

test('built-in plugins provide default system mappings without creating configuration files', () =>
  fixture((root) => {
    const configurations = createBuiltinConfigurations(root);
    const folder: string = configurations.retropie.snapshot().mappings.nes;
    const platforms: readonly string[] = configurations.launchbox.snapshot().mappings.nes;
    const artwork: string = configurations.libretro.snapshot().mappings.nes;
    assert.equal(folder, 'nes');
    assert.deepEqual(platforms, ['Nintendo Entertainment System']);
    assert.equal(artwork, 'Nintendo - Nintendo Entertainment System');
    for (const configuration of Object.values(configurations)) {
      assert.equal(configuration.snapshot().warning, null);
    }
    assert.equal(existsSync(path.join(root, 'plugins')), false);
  }));

test('plugin configurations persist independently and reset to defaults', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ custom: ' custom-folder ' });
    assert.equal(stores.libretro.snapshot().mappings.nes, 'Nintendo - Nintendo Entertainment System');
    stores.launchbox.save({ custom: [' Custom platform ', 'Alias'] });
    stores.libretro.save({ custom: ' Custom Platform ' });
    const loaded = createBuiltinConfigurations(root);
    assert.deepEqual({ ...loaded.retropie.snapshot().mappings }, { custom: 'custom-folder' });
    assert.deepEqual({ ...loaded.launchbox.snapshot().mappings }, { custom: ['Custom platform', 'Alias'] });
    assert.deepEqual({ ...loaded.libretro.snapshot().mappings }, { custom: 'Custom Platform' });
    assert.ok(Object.isFrozen(loaded.launchbox.snapshot().mappings.custom));
    assert.ok(Object.isFrozen(loaded.libretro.snapshot().mappings));

    assert.equal(stores.retropie.reset().mappings.nes, 'nes');
    assert.equal(stores.libretro.snapshot().mappings.custom, 'Custom Platform');
    assert.deepEqual(stores.launchbox.snapshot().mappings.custom, ['Custom platform', 'Alias']);
    assert.deepEqual(stores.launchbox.reset().mappings.nes, ['Nintendo Entertainment System']);
    assert.equal(stores.libretro.reset().mappings.nes, 'Nintendo - Nintendo Entertainment System');
    const reloaded = createBuiltinConfigurations(root);
    for (const configuration of Object.values(reloaded)) {
      assert.equal(configuration.snapshot().mappings.custom, undefined);
    }
    assert.deepEqual(reloaded.retropie.snapshot(), stores.retropie.snapshot());
    assert.deepEqual(reloaded.launchbox.snapshot(), stores.launchbox.snapshot());
    assert.deepEqual(reloaded.libretro.snapshot(), stores.libretro.snapshot());
  }));

test('plugin-specific validation rejects unsafe mapping keys and values', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    assert.throws(() => stores.retropie.save(JSON.parse('{"__proto__":"nes"}')), /Invalid mapping/);
    for (const value of ['', '../escape', 'NES', 'a'.repeat(51), ['nes']]) {
      assert.throws(() => stores.retropie.save({ nes: value }), /Invalid RetroPie/);
    }
    assert.equal(stores.retropie.save({ nes: 'con' }).mappings.nes, 'con');
    assert.equal(stores.retropie.save({ nes: 'a'.repeat(50) }).mappings.nes, 'a'.repeat(50));
    for (const value of ['', '../escape', 'Game%20Boy', 'a'.repeat(201), ['NES']]) {
      assert.throws(() => stores.libretro.save({ nes: value }), /Invalid Libretro/);
    }
    assert.equal(stores.libretro.save({ nes: 'a'.repeat(200) }).mappings.nes, 'a'.repeat(200));
    for (const value of ['NES', [''], [123], Array(1), ['a'.repeat(257)], ['Bad\u0000Name']]) {
      assert.throws(() => stores.launchbox.save({ nes: value }), /Invalid LaunchBox/);
    }
    const aliases = ['a'.repeat(256)];
    assert.deepEqual(stores.launchbox.save({ nes: aliases }).mappings.nes, aliases);
    assert.ok(Object.isFrozen(stores.launchbox.snapshot().mappings.nes));
  }));

test('catalogue and mapping editors enforce the same system identifiers', () =>
  fixture((root) => {
    const store = createBuiltinConfigurations(root).retropie;
    for (const id of ['', '__proto__', 'constructor', 'prototype', 'Uppercase', 'a'.repeat(65)]) {
      assert.throws(() => new SystemCatalogue({ systems: [{ ...system, id }] }));
      assert.throws(() => store.save({ [id]: 'nes' }));
      assert.throws(() => mappingValues([{ key: 0, systemId: id, value: 'nes' }], 'string'));
    }
    const id = 'custom-2';
    assert.ok(new SystemCatalogue({ systems: [{ ...system, id }] }).lookup(id));
    assert.equal(store.save({ [id]: 'nes' }).mappings[id], 'nes');
    assert.equal(mappingValues([{ key: 0, systemId: id, value: 'nes' }], 'string')[id], 'nes');
  }));

test('plugin configuration saves do not modify the system catalogue', () =>
  fixture((root) => {
    const file = path.join(root, 'systems.json');
    const clean = JSON.stringify({ systems: [system] });
    writeFileSync(file, clean);
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ custom: 'custom-folder' });
    stores.launchbox.save({ custom: ['Custom platform'] });
    stores.libretro.save({ custom: 'Custom Art' });
    assert.equal(readFileSync(file, 'utf8'), clean);
  }));

test('empty mapping configurations disable default mappings until reset', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    for (const configuration of Object.values(stores)) {
      assert.deepEqual(Object.keys(configuration.save({}).mappings), []);
    }
    const loaded = createBuiltinConfigurations(root);
    for (const configuration of Object.values(loaded)) {
      assert.deepEqual(Object.keys(configuration.snapshot().mappings), []);
      assert.equal(configuration.snapshot().warning, null);
      assert.ok(Object.keys(configuration.reset().mappings).length > 0);
    }
    assert.deepEqual(stores.launchbox.save({ nes: [] }).mappings.nes, []);
  }));

test('invalid configuration files provide read-only defaults and preserve their contents', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    for (const configuration of Object.values(stores)) {
      configuration.reset();
    }
    for (const content of ['{invalid', '{"nes":42}']) {
      for (const id of ['retropie', 'launchbox', 'libretro'] as const) {
        const file = path.join(root, 'plugins', `${id}.json`);
        writeFileSync(file, content);
        const invalid = createBuiltinConfigurations(root)[id];
        assert.match(invalid.snapshot().warning ?? '', /Could not load/);
        assert.deepEqual(invalid.snapshot().mappings, stores[id].snapshot().mappings);
        assert.throws(() => invalid.save({}), /Could not load/);
        assert.throws(() => invalid.reset(), /Could not load/);
        assert.equal(readFileSync(file, 'utf8'), content);
      }
    }
  }));

test('persisted mappings are used by integrations and unresolved system IDs remain inactive', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ custom: 'custom-folder', missing: 'missing-folder' });
    stores.libretro.save({ custom: 'Custom Art', missing: 'Missing Art' });
    stores.launchbox.save({ custom: ['Custom Metadata'] });
    const loaded = createBuiltinConfigurations(root);
    const catalogue = new SystemCatalogue({ systems: [system] });
    const platforms = new RetroPiePlatformResolver({}, catalogue, loaded.retropie.snapshot().mappings);
    assert.equal(platforms.resolveSystem('custom'), 'custom-folder');
    assert.equal(platforms.resolveSystem('missing'), undefined);
    const mappings = loaded.libretro.snapshot().mappings;
    assert.equal(LibretroPlatformResolver.resolve('Custom', catalogue, mappings), 'Custom Art');
    assert.equal(LibretroPlatformResolver.resolve('Missing Art', catalogue, mappings), null);
    const search = new LaunchBoxSearch(
      { title: 'Game', platform: 'Custom' },
      catalogue,
      loaded.launchbox.snapshot().mappings
    );
    assert.deepEqual(search.normalizedPlatforms, ['custom', 'custommetadata']);
  }));

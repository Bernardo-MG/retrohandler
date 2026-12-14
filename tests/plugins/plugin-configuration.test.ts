import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';
import { SystemCatalogue } from '../../src/main/systems';
import { HttpClient } from '../../src/main/components/http/http-client';
import { createTestImageCache } from '../helpers/image-cache';
import { mappingValues } from '../../src/renderer/features/plugins/plugin-management-model';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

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
    'launchbox/launchbox',
    'launchbox/launchbox-downloader',
    'launchbox/launchbox-parser',
    'launchbox/launchbox-database',
    'libretro/libretro',
    'libretro/libretro-catalogue',
    'libretro/libretro-title-matcher',
    'retropie/retropie'
  ]) {
    const filename = require.resolve(`../../src/main/plugins/implementations/${module}`);
    assert.equal(require.cache[filename], undefined);
  }
});

test('built-in plugins provide default system mappings without creating configuration files', () =>
  fixture((root) => {
    const configurations = createBuiltinConfigurations(root);
    const folder: string = configurations.retropie.mappings.nes;
    const platforms: readonly string[] = configurations.launchbox.mappings.nes;
    const artwork: string = configurations.libretro.mappings.nes;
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
    assert.ok(Object.isFrozen(loaded.launchbox.mappings.custom));
    assert.ok(Object.isFrozen(loaded.libretro.mappings));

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

test('persisted mappings are used by integrations and unresolved system IDs remain inactive', async (t) => {
  const { Libretro } = await import('../../src/main/plugins/implementations/libretro/libretro');
  const { LaunchBoxDatabase } = await import(
    '../../src/main/plugins/implementations/launchbox/launchbox-database'
  );
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-plugins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stores = createBuiltinConfigurations(root);
  stores.retropie.save({ custom: 'custom-folder', missing: 'missing-folder' });
  stores.libretro.save({ custom: 'Custom Art', missing: 'Missing Art' });
  stores.launchbox.save({ custom: ['Custom Metadata'] });
  const loaded = createBuiltinConfigurations(root);
  const catalogue = new SystemCatalogue({ systems: [system] });
  const validator = new RetroPieValidator(
    () => catalogue,
    () => loaded.retropie.mappings
  );
  const entries = ['custom', 'missing'].map((systemId) => ({
    id: systemId,
    source: '/source',
    folder: '/source',
    filename: 'Game.zip',
    name: 'Game',
    systemId,
    sourceSystemId: systemId,
    bytes: 1
  }));
  const result = validator.validate(entries, {});
  assert.deepEqual([...result.references.keys()], ['roms/custom-folder/game.zip']);
  assert.deepEqual(result.validation.warnings, ['Unmapped system: missing']);
  loaded.retropie.save({ custom: 'new-folder', missing: 'missing-folder' });
  assert.deepEqual([...validator.validate(entries, {}).references.keys()], ['roms/new-folder/game.zip']);
  assert.deepEqual([...result.references.keys()], ['roms/custom-folder/game.zip']);
  const urls: string[] = [];
  const provider = new Libretro(
    createTestImageCache(root),
    new HttpClient(async (url) => {
      urls.push(String(url));
      return new Response('Unrelated.png');
    }),
    () => catalogue,
    () => loaded.libretro.mappings
  );
  assert.deepEqual(await provider.search({ system: 'Custom', query: 'Game' }), []);
  await assert.rejects(provider.search({ system: 'Missing Art', query: 'Game' }), /No Libretro/);
  assert.deepEqual(urls, ['https://thumbnails.libretro.com/Custom%20Art/Named_Boxarts/.index']);
  loaded.libretro.save({ custom: 'New Art' });
  assert.deepEqual(await provider.search({ system: 'Custom', query: 'Game' }), []);
  assert.deepEqual(urls, [
    'https://thumbnails.libretro.com/Custom%20Art/Named_Boxarts/.index',
    'https://thumbnails.libretro.com/New%20Art/Named_Boxarts/.index'
  ]);
  const database = new LaunchBoxDatabase(
    path.join(root, 'catalogue.sqlite'),
    sqliteTestAdapter,
    () => catalogue,
    () => loaded.launchbox.mappings
  );
  const game = { title: 'Game', released: '', description: '', developer: '', publisher: '', genre: '' };
  await database.write(
    [
      { ...game, id: 1, platform: 'Other' },
      { ...game, id: 2, platform: 'Custom Metadata' }
    ],
    { signal: new AbortController().signal, reportProgress: () => {} }
  );
  assert.equal(database.search('Game', 'Custom')[0].id, 2);
  loaded.launchbox.save({ custom: ['Other'] });
  assert.equal(database.search('Game', 'Custom')[0].id, 1);
});

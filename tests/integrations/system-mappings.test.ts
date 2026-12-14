import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';
import retroPieMappings from '../../src/main/plugins/implementations/retropie/default-mappings.json';
import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import launchBoxMappings from '../../src/main/plugins/implementations/launchbox/default-mappings.json';
import { Libretro } from '../../src/main/plugins/implementations/libretro/libretro';
import { HttpClient } from '../../src/main/components/http/http-client';
import { createTestImageCache } from '../helpers/image-cache';
import libretroMappings from '../../src/main/plugins/implementations/libretro/default-mappings.json';
import { mappingRows } from '../../src/renderer/features/export/export-model';

const defaults = createDefaultSystemCatalogue();
const renamed = new SystemCatalogue({
  systems: [
    { ...defaults.get('snes')!, name: 'Renamed console' },
    { id: 'custom', name: 'Custom system', manufacturer: null, extensions: ['.custom'] }
  ]
});

test('all bundled integration mappings refer to existing system IDs', () => {
  for (const mappings of [retroPieMappings, libretroMappings, launchBoxMappings]) {
    assert.ok(Object.keys(mappings).length > 0);
    for (const id of Object.keys(mappings)) {
      assert.ok(defaults.get(id), `Unknown system ID: ${id}`);
    }
  }
  assert.equal(retroPieMappings.dos, 'pc');
  assert.equal(libretroMappings.snes, 'Nintendo - Super Nintendo Entertainment System');
  assert.deepEqual(launchBoxMappings.snes, ['Super Nintendo Entertainment System']);
});

test('RetroPie layout and renderer use the same explicit mappings by stable ID', () => {
  const entries = ['snes', 'custom'].map((systemId) => ({
    id: systemId,
    source: '/source',
    folder: '/source',
    filename: 'Game.zip',
    name: 'Game',
    systemId,
    sourceSystemId: systemId,
    bytes: 1
  }));
  const validator = new RetroPieValidator(() => renamed);
  const result = validator.validate(entries, {});
  assert.deepEqual([...result.references.keys()], ['roms/snes/game.zip']);
  assert.deepEqual(result.validation.warnings, ['Unmapped system: custom']);
  const configured = new RetroPieValidator(
    () => renamed,
    () => ({ custom: 'new-folder' })
  );
  assert.ok(configured.validate([entries[1]], {}).references.has('roms/new-folder/game.zip'));
  assert.deepEqual(mappingRows(['snes', 'custom'], {}, renamed.snapshot(), retroPieMappings), [
    { systemId: 'snes', name: 'Renamed console', folder: 'snes' },
    { systemId: 'custom', name: 'Custom system', folder: '' }
  ]);
  assert.deepEqual(mappingRows(['snes'], {}, renamed.snapshot(), {}), [
    { systemId: 'snes', name: 'Renamed console', folder: '' }
  ]);
});

test('Libretro resolves configured names without requiring integration fields on systems', async () => {
  const platform = libretroMappings.snes;
  const urls: string[] = [];
  const http = new HttpClient(async (url) => {
    urls.push(String(url));
    return new Response('Unrelated.png');
  });
  let systems = renamed;
  let mappings: Readonly<Partial<Record<string, string>>> = libretroMappings;
  const provider = new Libretro(
    createTestImageCache(os.tmpdir()),
    http,
    () => systems,
    () => mappings
  );
  for (const system of ['Renamed console', platform, 'snes']) {
    assert.deepEqual(await provider.search({ system, query: 'Game' }), []);
  }
  assert.deepEqual(urls, [
    `https://thumbnails.libretro.com/${encodeURIComponent(platform)}/Named_Boxarts/.index`
  ]);
  await assert.rejects(provider.search({ system: 'Custom system', query: 'Game' }), /No Libretro/);
  mappings = { custom: 'Custom - Platform' };
  assert.deepEqual(await provider.search({ system: 'custom', query: 'Game' }), []);
  assert.equal(urls.at(-1), 'https://thumbnails.libretro.com/Custom%20-%20Platform/Named_Boxarts/.index');
  mappings = { custom: '../unsafe' };
  await assert.rejects(provider.search({ system: 'custom', query: 'Game' }), /No Libretro/);
  systems = new SystemCatalogue({ systems: [] });
  mappings = libretroMappings;
  await assert.rejects(provider.search({ system: 'snes', query: 'Game' }), /No Libretro/);
  assert.equal(urls.length, 2);
});

test('LaunchBox searches using explicit mappings even when the system has been renamed', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-mapped-search-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'catalogue.sqlite');
  const database = new LaunchBoxDatabase(file, sqliteTestAdapter, () => renamed);
  const game = {
    title: 'Game',
    released: '',
    description: '',
    developer: '',
    publisher: '',
    genre: ''
  };
  await database.write(
    [
      { ...game, id: 1, platform: 'Unmapped platform' },
      { ...game, id: 2, platform: 'Super Nintendo Entertainment System' },
      { ...game, id: 3, platform: 'Other platform' }
    ],
    { signal: new AbortController().signal, reportProgress: () => {} }
  );
  assert.equal(database.search('Game', 'Renamed console')[0].id, 2);
  const custom = new LaunchBoxDatabase(
    file,
    sqliteTestAdapter,
    () => renamed,
    () => ({
      custom: ['Other platform']
    })
  );
  assert.equal(custom.search('Game', 'custom')[0].id, 3);
});

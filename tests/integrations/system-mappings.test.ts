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
  assert.equal(RetroPieValidator.resolveSystem('snes', {}, renamed), 'snes');
  assert.equal(RetroPieValidator.resolveSystem('custom', {}, renamed), undefined);
  assert.equal(
    RetroPieValidator.resolveSystem('custom', {}, renamed, { custom: 'new-folder' }),
    'new-folder'
  );
  assert.deepEqual(mappingRows(['snes', 'custom'], {}, renamed.snapshot(), retroPieMappings), [
    { systemId: 'snes', name: 'Renamed console', folder: 'snes' },
    { systemId: 'custom', name: 'Custom system', folder: '' }
  ]);
  assert.deepEqual(mappingRows(['snes'], {}, renamed.snapshot(), {}), [
    { systemId: 'snes', name: 'Renamed console', folder: '' }
  ]);
});

test('Libretro resolves configured names without requiring integration fields on systems', () => {
  const platform = libretroMappings.snes;
  assert.equal(Libretro.resolvePlatform('Renamed console', renamed), platform);
  assert.equal(Libretro.resolvePlatform(platform, renamed), platform);
  assert.equal(Libretro.resolvePlatform('snes', renamed), platform);
  assert.equal(Libretro.resolvePlatform('Custom system', renamed), null);
  assert.equal(
    Libretro.resolvePlatform('custom', renamed, { custom: 'Custom - Platform' }),
    'Custom - Platform'
  );
  assert.equal(Libretro.resolvePlatform('custom', renamed, { custom: '../unsafe' }), null);
  assert.equal(Libretro.resolvePlatform('snes', new SystemCatalogue({ systems: [] })), null);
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
  const custom = new LaunchBoxDatabase(file, sqliteTestAdapter, () => renamed, () => ({
    custom: ['Other platform']
  }));
  assert.equal(custom.search('Game', 'custom')[0].id, 3);
});

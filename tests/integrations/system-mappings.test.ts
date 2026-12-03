import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';
import { resolveRetroPieRom } from '../../src/main/plugins/implementations/retropie/retropie-rom';
import retroPieMappings from '../../src/main/plugins/implementations/retropie/default-mappings.json';
import { LaunchBoxTitleMatcher } from '../../src/main/plugins/implementations/launchbox/launchbox-title-matcher';
import launchBoxMappings from '../../src/main/plugins/implementations/launchbox/default-mappings.json';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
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
  assert.equal(Object.keys(retroPieMappings).length, 29);
  assert.equal(Object.keys(libretroMappings).length, 25);
  assert.equal(Object.keys(launchBoxMappings).length, 8);
  for (const mappings of [retroPieMappings, libretroMappings, launchBoxMappings]) {
    for (const id of Object.keys(mappings)) {
      assert.ok(defaults.get(id), `Unknown system ID: ${id}`);
    }
  }
  assert.equal(retroPieMappings.dos, 'pc');
  assert.equal(libretroMappings.snes, 'Nintendo - Super Nintendo Entertainment System');
  assert.deepEqual(launchBoxMappings.snes, ['Super Nintendo Entertainment System']);
});

test('RetroPie layout and renderer use the same explicit mappings by stable ID', () => {
  const platforms = new RetroPiePlatformResolver({}, renamed);
  const entry = { system: 'Renamed console', relativePath: 'Game.sfc' };
  assert.deepEqual(resolveRetroPieRom(entry, platforms), {
    system: 'snes',
    filename: 'Game.sfc',
    relativeDestination: 'roms/snes/Game.sfc'
  });
  const custom = { ...entry, system: 'Custom system' };
  assert.deepEqual(resolveRetroPieRom(custom, platforms), { warning: 'Unmapped system: Custom system' });
  const configured = new RetroPiePlatformResolver({}, renamed, { custom: 'new-folder' });
  assert.deepEqual(resolveRetroPieRom(custom, configured), {
    system: 'new-folder',
    filename: 'Game.sfc',
    relativeDestination: 'roms/new-folder/Game.sfc'
  });
  assert.deepEqual(
    mappingRows(['Renamed console', 'Custom system'], {}, renamed.snapshot(), retroPieMappings),
    [
      { system: 'Renamed console', folder: 'snes' },
      { system: 'Custom system', folder: '' }
    ]
  );
  assert.deepEqual(mappingRows(['Renamed console'], {}, renamed.snapshot(), {}), [
    { system: 'Renamed console', folder: '' }
  ]);
});

test('Libretro resolves configured names without requiring integration fields on systems', () => {
  const platform = libretroMappings.snes;
  assert.equal(LibretroPlatformResolver.resolve('Renamed console', renamed), platform);
  assert.equal(LibretroPlatformResolver.resolve(platform, renamed), platform);
  assert.equal(LibretroPlatformResolver.resolve('snes', renamed), platform);
  assert.equal(LibretroPlatformResolver.resolve('Custom system', renamed), null);
  assert.equal(
    LibretroPlatformResolver.resolve('custom', renamed, { custom: 'Custom - Platform' }),
    'Custom - Platform'
  );
  assert.equal(LibretroPlatformResolver.resolve('custom', renamed, { custom: '../unsafe' }), null);
  assert.equal(LibretroPlatformResolver.resolve('snes', new SystemCatalogue({ systems: [] })), null);
});

test('LaunchBox ranking uses its own mappings when the system has been renamed', () => {
  const candidates = [
    { id: 1, title: 'Game', platform: 'Other platform', released: '' },
    { id: 2, title: 'Game', platform: launchBoxMappings.snes[0], released: '' }
  ];
  const matcher = new LaunchBoxTitleMatcher({ title: 'Game', platform: 'Renamed console' }, renamed);
  assert.equal(matcher.rank(candidates)[0].id, 2);
  const customMatcher = new LaunchBoxTitleMatcher({ title: 'Game', platform: 'custom' }, renamed, {
    custom: ['Other platform']
  });
  assert.equal(customMatcher.rank(candidates)[0].id, 1);
});

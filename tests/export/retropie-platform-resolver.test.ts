import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';

test('RetroPie system mapping respects own overrides and rejects invalid destinations', () => {
  const entry = { system: 'Nintendo Entertainment System', filename: 'Game.zip' };
  assert.deepEqual(new RetroPiePlatformResolver({}).resolveRom(entry), {
    system: 'nes',
    filename: 'Game.zip',
    relativeDestination: 'roms/nes/Game.zip'
  });
  assert.deepEqual(
    new RetroPiePlatformResolver({ 'Nintendo Entertainment System': 'custom' }).resolveRom(entry),
    {
      system: 'custom',
      filename: 'Game.zip',
      relativeDestination: 'roms/custom/Game.zip'
    }
  );
  assert.deepEqual(
    new RetroPiePlatformResolver(Object.create({ Unknown: 'nes' })).resolveRom({
      ...entry,
      system: 'Unknown'
    }),
    { warning: 'Unmapped system: Unknown' }
  );
  assert.deepEqual(new RetroPiePlatformResolver({}).resolveRom({ ...entry, system: 'constructor' }), {
    warning: 'Unmapped system: constructor'
  });
  assert.deepEqual(
    new RetroPiePlatformResolver({ 'Nintendo Entertainment System': 'con' }).resolveRom(entry),
    { system: 'con', filename: 'Game.zip', relativeDestination: 'roms/con/Game.zip' }
  );
  for (const invalid of ['', '../escape', 'NES', 'a'.repeat(51)]) {
    assert.deepEqual(
      new RetroPiePlatformResolver({ 'Nintendo Entertainment System': invalid }).resolveRom(entry),
      { warning: 'Unmapped system: Nintendo Entertainment System' }
    );
  }
});

test('RetroPie ROM layout uses original filenames and reports unsupported formats and names', () => {
  const platforms = new RetroPiePlatformResolver({});
  const entry = { system: 'Nintendo Entertainment System', filename: 'Game.zip' };
  const expected = { system: 'nes', filename: 'Game.zip', relativeDestination: 'roms/nes/Game.zip' };
  assert.deepEqual(platforms.resolveRom(entry), expected);
  assert.match(
    (platforms.resolveRom({ ...entry, filename: 'subdir\\Game.zip' }) as { warning: string }).warning,
    /Unsupported filename/
  );
  assert.match(
    (platforms.resolveRom({ ...entry, system: 'Unknown' }) as { warning: string }).warning,
    /Unmapped system/
  );
  assert.match(
    (platforms.resolveRom({ ...entry, filename: 'Game.7Z' }) as { warning: string }).warning,
    /compatibility/
  );
  assert.match(
    (platforms.resolveRom({ ...entry, filename: 'Game\u0001.zip' }) as { warning: string }).warning,
    /Unsupported filename/
  );
  assert.deepEqual(platforms.resolveRom({ ...entry, filename: 'Game?.zip' }), {
    system: 'nes',
    filename: 'Game?.zip',
    relativeDestination: 'roms/nes/Game?.zip'
  });
});

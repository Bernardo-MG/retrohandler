import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';
import { RomFormats } from '../../src/main/rom/rom-formats';
import { SystemCatalogue } from '../../src/main/systems';

const matcher = new LibretroTitleMatcher();
const files = ['Game (Brazil).png', 'Game (Japan).png', 'Game (Custom Territory).png', 'Game (USA).png'];

test('Libretro ranks arbitrary region labels without excluding other regions', () => {
  for (const region of ['Brazil', 'Custom Territory', 'Japan']) {
    const matches = matcher.match(files, { title: 'Game', region });
    assert.equal(matches[0], `Game (${region}).png`);
    assert.equal(matches.length, files.length);
  }
  assert.equal(matcher.match(files, { title: 'Game', region: 'bRaZiL' })[0], 'Game (Brazil).png');
});

test('Libretro normalizes its known aliases and matches combined region tags', () => {
  const alternatives = ['Alien 3 (USA).png', 'Alien 3 (1993)(LJN)(EU).png'];
  assert.equal(
    matcher.match(alternatives, { title: 'Alien 3', region: 'Europe' })[0],
    'Alien 3 (1993)(LJN)(EU).png'
  );
  assert.equal(matcher.match(files, { title: 'Game', region: 'US' })[0], 'Game (USA).png');
  assert.equal(matcher.match(files, { title: 'Game', region: 'JP' })[0], 'Game (Japan).png');
  assert.equal(matcher.match(files, { title: 'Game', region: 'Brazil, Europe' })[0], 'Game (Brazil).png');
  assert.equal(
    matcher.match(['Game (Brazil, Japan).png', 'Game (USA).png'], { title: 'Game', region: 'JP' })[0],
    'Game (Brazil, Japan).png'
  );
});

test('Libretro keeps title matching independent of unknown or omitted regions', () => {
  const candidates = [...files, 'Other Game.png', 'Game 2.png'];
  const neutral = matcher.match(candidates, { title: 'Game' });
  assert.deepEqual(matcher.match(candidates, { title: 'Game', region: 'Unknown Territory' }), neutral);
  assert.ok(!neutral.includes('Other Game.png'));
});

test('Libretro recognizes configured ROM and archive extensions, preserving unknown suffixes', () => {
  assert.equal(matcher.candidates(['folder/Game.NDS'])[0], 'Game');
  assert.equal(matcher.candidates(['folder\\Game.RAR'])[0], 'Game');
  assert.equal(matcher.candidates(['Game.unknown'])[0], 'Game.unknown');
  let catalogue = new SystemCatalogue({ systems: [] });
  const custom = new LibretroTitleMatcher(new RomFormats(() => catalogue));
  assert.equal(custom.candidates(['Game.custom'])[0], 'Game.custom');
  catalogue = new SystemCatalogue({
    systems: [{ id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.custom'] }]
  });
  assert.equal(custom.candidates(['Game.CUSTOM'])[0], 'Game');
});

test('Libretro bounds candidate names and catalogue matches', () => {
  const names = Array.from({ length: 40 }, (_, index) => `Game ${index}.nes`);
  assert.deepEqual(
    matcher.candidates(names),
    names.slice(0, 24).map((name) => name.slice(0, -4))
  );
  assert.deepEqual(matcher.candidates(['Game (USA).zip', 'Game (USA).zip']), [
    'Game (USA)',
    'Game (Europe)',
    'Game (Japan)',
    'Game (USA, Europe)',
    'Game (World)',
    'Game'
  ]);
  const catalogue = names.map((name) => name.replace('.nes', '.png'));
  assert.equal(matcher.match(catalogue, { title: 'Game' }).length, 32);
  assert.deepEqual(matcher.match(catalogue, { title: 'G' }), []);
});

test('Libretro prioritizes distinct exact names before generating regional variants', () => {
  const names = ['Game & More.zip', 'Game _ More.nes', 'Second (Japan).zip', 'Third.nes'];
  const candidates = matcher.candidates(names);
  assert.deepEqual(candidates.slice(0, 3), ['Game _ More', 'Second (Japan)', 'Third']);
  assert.equal(new Set(candidates).size, candidates.length);
  assert.ok(candidates.includes('Second (USA)'));
  assert.equal(matcher.candidates([]).length, 0);
});

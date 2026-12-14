import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';

const matcher = new LibretroTitleMatcher();
const files = ['Game (Brazil).png', 'Game (Japan).png', 'Game (Custom Territory).png', 'Game (USA).png'];

test('Libretro ranks arbitrary region labels without excluding other regions', () => {
  for (const region of ['Brazil', 'Custom Territory', 'Japan']) {
    const matches = matcher.match(files, 'Game', region);
    assert.equal(matches[0], `Game (${region}).png`);
    assert.equal(matches.length, files.length);
  }
  assert.equal(matcher.match(files, 'Game', 'bRaZiL')[0], 'Game (Brazil).png');
});

test('Libretro normalizes its known aliases and matches combined region tags', () => {
  const alternatives = ['Alien 3 (USA).png', 'Alien 3 (1993)(LJN)(EU).png'];
  assert.equal(matcher.match(alternatives, 'Alien 3', 'Europe')[0], 'Alien 3 (1993)(LJN)(EU).png');
  assert.equal(matcher.match(files, 'Game', 'US')[0], 'Game (USA).png');
  assert.equal(matcher.match(files, 'Game', 'JP')[0], 'Game (Japan).png');
  assert.equal(matcher.match(files, 'Game', 'Brazil, Europe')[0], 'Game (Brazil).png');
  assert.equal(
    matcher.match(['Game (Brazil, Japan).png', 'Game (USA).png'], 'Game', 'JP')[0],
    'Game (Brazil, Japan).png'
  );
});

test('Libretro keeps title matching independent of unknown or omitted regions', () => {
  const candidates = [...files, 'Other Game.png', 'Game 2.png'];
  const neutral = matcher.match(candidates, 'Game');
  assert.deepEqual(matcher.match(candidates, 'Game', 'Unknown Territory'), neutral);
  assert.ok(!neutral.includes('Other Game.png'));
});

test('Libretro constructs one filename from structured game identity', () => {
  assert.equal(
    matcher.filename({ system: 'nes', title: 'Game & More', region: 'USA', revision: 'Rev 1' }),
    'Game _ More (USA) (Rev 1).png'
  );
  assert.equal(matcher.filename({ system: 'nes', title: 'Game.unknown' }), 'Game.unknown.png');
  assert.equal(matcher.filename({ system: 'nes', title: '' }), null);
  assert.equal(matcher.filename({ system: 'nes', title: 'a'.repeat(217) }), null);
});

test('Libretro bounds manual catalogue matches', () => {
  const catalogue = Array.from({ length: 40 }, (_, index) => `Game ${index}.png`);
  assert.equal(matcher.match(catalogue, 'Game').length, 32);
  assert.deepEqual(matcher.match(catalogue, 'G'), []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectRomRegion } from '../../src/main/plugins/implementations/libretro/rom-region';

test('ROM region detection preserves arbitrary filename region labels', () => {
  assert.equal(detectRomRegion('Game (Europe).nes'), 'Europe');
  assert.equal(detectRomRegion('Game [US].zip'), 'US');
  assert.equal(detectRomRegion('Game (JP).png'), 'JP');
  assert.equal(detectRomRegion('Game (Brazil).nes'), 'Brazil');
  assert.equal(detectRomRegion('Game (World).nes'), 'World');
  assert.equal(detectRomRegion('Game (Custom Territory).nes'), 'Custom Territory');
  assert.equal(detectRomRegion('Game (日本).nes'), '日本');
  assert.equal(detectRomRegion('Game (USA, Europe).nes'), 'USA, Europe');
});

test('ROM region detection supports conventional and explicitly labelled tags', () => {
  assert.equal(detectRomRegion('Game (1993)(LJN)(EU).png'), 'EU');
  assert.equal(detectRomRegion('Game (Korea) (Rev 1).nes'), 'Korea');
  assert.equal(detectRomRegion('Game (Brazil) (En,Fr).nes'), 'Brazil');
  assert.equal(detectRomRegion('Game (Publisher) [Region: Custom Territory].nes'), 'Custom Territory');
});

test('ROM region detection ignores directories, untagged titles and common non-region tags', () => {
  assert.equal(detectRomRegion('USA/Game.nes'), undefined);
  assert.equal(detectRomRegion('C:\\Japan\\Game (USA).nes'), 'USA');
  assert.equal(detectRomRegion('Europe Racer.nes'), undefined);
  assert.equal(detectRomRegion('Game (Rev 1) (Beta) [!].nes'), undefined);
});

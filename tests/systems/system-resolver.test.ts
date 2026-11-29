import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue, SystemResolver } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('only configured extensions provide system hints', () => {
  const resolver = new SystemResolver(defaults);
  assert.equal(resolver.resolve('S-N-E-S/game.gb')?.id, 'gb');
  assert.equal(resolver.resolve('snes/gb/game.gb')?.id, 'gb');
  assert.equal(resolver.resolve('game.GBA')?.id, 'gba');
  assert.equal(resolver.resolve('game.iso'), undefined);
  for (const extension of ['.bin', '.cue', '.chd', '.rom', '.wad']) {
    assert.equal(resolver.resolve(`game${extension}`), undefined);
  }
  for (const [extension, id] of [
    ['.ngp', 'ngp'],
    ['.ngc', 'ngpc'],
    ['.ws', 'wonderswan'],
    ['.wsc', 'wonderswancolor'],
    ['.gdi', 'dreamcast'],
    ['.cdi', 'dreamcast']
  ]) {
    assert.equal(resolver.resolve(`game${extension}`)?.id, id);
  }
  assert.equal(resolver.resolve('constructor/game.zip'), undefined);
});

test('custom systems are recognized and conflicting hints do not choose arbitrarily', () => {
  const nes = defaults.get('nes')!;
  const custom = { ...nes, id: 'custom', name: 'Custom', extensions: ['.custom', '.nes'] };
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [nes, custom] });
  const resolver = new SystemResolver(catalogue);
  assert.equal(resolver.resolve('game.nes'), undefined);
  assert.equal(resolver.resolve('custom/game.nes'), undefined);
  assert.equal(resolver.resolve('game.custom')?.id, 'custom');
  assert.equal(resolver.resolve('nes/game.fds')?.id, 'nes');
});

test('systems absent from the catalogue do not contribute hints', () => {
  const catalogue = new SystemCatalogue({ systems: [] });
  const resolver = new SystemResolver(catalogue);
  assert.equal(resolver.resolve('nes/game.nes'), undefined);
  assert.equal(resolver.resolve('game.nes'), undefined);
  assert.equal(catalogue.get('nes'), undefined);
});

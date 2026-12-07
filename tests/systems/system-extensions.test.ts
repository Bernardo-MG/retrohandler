import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('only configured extensions provide system hints', () => {
  assert.equal(defaults.systemForExtension('.gb')?.id, 'gb');
  assert.equal(defaults.systemForExtension('.GBA')?.id, 'gba');
  assert.equal(defaults.systemForExtension('.iso'), undefined);
  for (const extension of ['.bin', '.cue', '.chd', '.rom', '.wad']) {
    assert.equal(defaults.systemForExtension(extension), undefined);
  }
  for (const [extension, id] of [
    ['.ngp', 'ngp'],
    ['.ngc', 'ngpc'],
    ['.ws', 'wonderswan'],
    ['.wsc', 'wonderswancolor'],
    ['.gdi', 'dreamcast'],
    ['.cdi', 'dreamcast']
  ]) {
    assert.equal(defaults.systemForExtension(extension)?.id, id);
  }
  assert.equal(defaults.systemForExtension('.zip'), undefined);
});

test('custom systems are recognized and conflicting hints do not choose arbitrarily', () => {
  const nes = defaults.get('nes')!;
  const custom = { ...nes, id: 'custom', name: 'Custom', extensions: ['.custom', '.nes'] };
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [nes, custom] });
  assert.equal(catalogue.systemForExtension('.nes'), undefined);
  assert.equal(catalogue.systemForExtension('.custom')?.id, 'custom');
  assert.equal(catalogue.systemForExtension('.fds')?.id, 'nes');
});

test('systems absent from the catalogue do not contribute hints', () => {
  const catalogue = new SystemCatalogue({ systems: [] });
  assert.equal(catalogue.systemForExtension('.nes'), undefined);
  assert.equal(catalogue.get('nes'), undefined);
});

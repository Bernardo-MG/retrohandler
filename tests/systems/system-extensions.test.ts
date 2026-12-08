import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('configured systems declare their supported extensions', () => {
  for (const [extension, id] of [
    ['.gb', 'gb'],
    ['.gba', 'gba'],
    ['.ngp', 'ngp'],
    ['.ngc', 'ngpc'],
    ['.ws', 'wonderswan'],
    ['.wsc', 'wonderswancolor'],
    ['.gdi', 'dreamcast'],
    ['.cdi', 'dreamcast']
  ]) {
    assert.ok(defaults.get(id)?.extensions.includes(extension));
    assert.equal(defaults.supportsExtension(extension), true);
  }
  assert.equal(defaults.supportsExtension('.unknown'), false);
});

test('multiple systems can declare the same extension', () => {
  const nes = defaults.get('nes')!;
  const custom = { ...nes, id: 'custom', name: 'Custom', extensions: ['.custom', '.nes'] };
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [nes, custom] });
  assert.ok(catalogue.get('nes')?.extensions.includes('.nes'));
  assert.ok(catalogue.get('custom')?.extensions.includes('.nes'));
  assert.equal(catalogue.supportsExtension('.custom'), true);
  assert.equal(catalogue.supportsExtension('.fds'), true);
});

test('systems absent from the catalogue do not contribute supported extensions', () => {
  const catalogue = new SystemCatalogue({ systems: [] });
  assert.equal(catalogue.supportsExtension('.nes'), false);
  assert.equal(catalogue.get('nes'), undefined);
});

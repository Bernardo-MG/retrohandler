import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue, SystemResolver } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('directory hints precede extension hints and unknown formats remain unresolved', () => {
  const resolver = new SystemResolver(defaults);
  assert.equal(resolver.resolve('S-N-E-S/game.gb')?.id, 'snes');
  assert.equal(resolver.resolve('snes/gb/game.gb')?.id, 'snes');
  assert.equal(resolver.resolve('game.GBA')?.id, 'gba');
  assert.equal(resolver.resolve('game.iso'), undefined);
  assert.equal(resolver.resolve('constructor/game.zip'), undefined);
});

test('custom systems are recognized and conflicting hints do not choose arbitrarily', () => {
  const nes = defaults.get('nes')!;
  const custom = { ...nes, id: 'custom', name: 'Custom', scanning: { ...nes.scanning, directories: ['custom'] } };
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [nes, custom] });
  const resolver = new SystemResolver(catalogue);
  assert.equal(resolver.resolve('game.nes'), undefined);
  assert.equal(resolver.resolve('custom/game.nes')?.id, 'custom');
  const conflict = new SystemResolver(
    new SystemCatalogue({ ...catalogue.snapshot(), systems: [nes, { ...custom, scanning: nes.scanning }] })
  );
  assert.equal(conflict.resolve('nes/game.nes'), undefined);
});

test('disabled systems do not contribute hints', () => {
  const nes = defaults.get('nes')!;
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [{ ...nes, enabled: false }] });
  const resolver = new SystemResolver(catalogue);
  assert.equal(resolver.resolve('nes/game.nes'), undefined);
  assert.equal(resolver.resolve('game.nes'), undefined);
  assert.equal(catalogue.get('nes')?.enabled, false);
});

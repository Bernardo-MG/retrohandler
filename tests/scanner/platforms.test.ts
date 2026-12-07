import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { RomFormats } from '../../src/main/rom/rom-formats';
import { SystemCatalogue, SystemResolver } from '../../src/main/systems';
import { inferPlatform } from '../../src/main/scanner/platforms';

test('scanner does not infer a system from ancestor names', () => {
  assert.equal(inferPlatform(path.join('constructor', 'game.nes')), 'Nintendo Entertainment System');
  assert.equal(inferPlatform(path.join('constructor', 'game.zip')), 'Needs identification');
  assert.equal(inferPlatform(path.join('constructor', 'snes', 'game.zip')), 'Needs identification');
});

test('shared extensions remain scannable but cannot identify a unique system', () => {
  const catalogue = new SystemCatalogue({
    systems: [
      { id: 'first', name: 'First', manufacturer: null, extensions: ['.one', '.shared', '.iso'] },
      { id: 'second', name: 'Second', manufacturer: null, extensions: ['.shared'] },
      { id: 'third', name: 'Third', manufacturer: null, extensions: ['.shared'] }
    ]
  });
  const resolver = new SystemResolver(catalogue);
  const formats = new RomFormats(() => catalogue);
  assert.equal(resolver.resolve('Game.ONE')?.id, 'first');
  assert.equal(resolver.resolve('Game.shared'), undefined);
  assert.equal(resolver.resolve('Game.unknown'), undefined);
  assert.equal(formats.isScannableRom('.SHARED'), true);
  assert.equal(formats.isDirectRom('.shared'), true);
  assert.equal(formats.isScannableRom('.unknown'), false);
  assert.equal(formats.isScannableRom('.iso'), true);
  assert.equal(formats.isDirectRom('.iso'), false);
  assert.equal(formats.isScannableRom('.zip'), true);
  assert.equal(formats.isDirectRom('.zip'), false);
});

test('ROM eligibility follows catalogue replacement while a resolver retains its snapshot', () => {
  let catalogue = new SystemCatalogue({
    systems: [{ id: 'first', name: 'First', manufacturer: null, extensions: ['.one'] }]
  });
  const resolver = new SystemResolver(catalogue);
  const formats = new RomFormats(() => catalogue);
  assert.equal(formats.isDirectRom('.one'), true);
  catalogue = new SystemCatalogue({
    systems: [{ id: 'second', name: 'Second', manufacturer: null, extensions: ['.two'] }]
  });
  assert.equal(formats.isDirectRom('.one'), false);
  assert.equal(formats.isDirectRom('.two'), true);
  assert.equal(resolver.resolve('Game.one')?.id, 'first');
  assert.equal(resolver.resolve('Game.two'), undefined);
});

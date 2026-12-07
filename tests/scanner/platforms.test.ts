import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomFormats } from '../../src/main/rom/rom-formats';
import { SystemCatalogue } from '../../src/main/systems';

test('shared extensions remain scannable but cannot identify a unique system', () => {
  const catalogue = new SystemCatalogue({
    systems: [
      { id: 'first', name: 'First', manufacturer: null, extensions: ['.one', '.shared', '.iso'] },
      { id: 'second', name: 'Second', manufacturer: null, extensions: ['.shared'] },
      { id: 'third', name: 'Third', manufacturer: null, extensions: ['.shared'] }
    ]
  });
  const formats = new RomFormats(() => catalogue);
  assert.equal(catalogue.systemForExtension('.ONE')?.id, 'first');
  assert.equal(catalogue.systemForExtension('.shared'), undefined);
  assert.equal(catalogue.systemForExtension('.unknown'), undefined);
  assert.equal(formats.isScannableRom('.SHARED'), true);
  assert.equal(formats.isDirectRom('.shared'), true);
  assert.equal(formats.isScannableRom('.unknown'), false);
  assert.equal(formats.isScannableRom('.iso'), true);
  assert.equal(formats.isDirectRom('.iso'), false);
  assert.equal(formats.isScannableRom('.zip'), true);
  assert.equal(formats.isDirectRom('.zip'), false);
});

test('ROM eligibility follows catalogue replacement while the original catalogue retains its snapshot', () => {
  let catalogue = new SystemCatalogue({
    systems: [{ id: 'first', name: 'First', manufacturer: null, extensions: ['.one'] }]
  });
  const original = catalogue;
  const formats = new RomFormats(() => catalogue);
  assert.equal(formats.isDirectRom('.one'), true);
  catalogue = new SystemCatalogue({
    systems: [{ id: 'second', name: 'Second', manufacturer: null, extensions: ['.two'] }]
  });
  assert.equal(formats.isDirectRom('.one'), false);
  assert.equal(formats.isDirectRom('.two'), true);
  assert.equal(original.systemForExtension('.one')?.id, 'first');
  assert.equal(original.systemForExtension('.two'), undefined);
});

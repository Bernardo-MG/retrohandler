import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomFormats } from '../../src/main/rom/rom-formats';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('ROM formats recognize supported extensions and archives', () => {
  const formats = new RomFormats(() => defaults);
  for (const extension of ['.NES', '.sfc', '.gba', '.ngp', '.ngc', '.ws', '.wsc', '.rom']) {
    assert.equal(formats.isScannableRom(extension), true);
  }
  for (const extension of [
    '.pbp',
    '.cso',
    '.cue',
    '.gdi',
    '.chd',
    '.iso',
    '.cdi',
    '.bin',
    '.ZIP',
    '.7z',
    '.rar'
  ]) {
    assert.equal(formats.isScannableRom(extension), true);
  }
  for (const extension of ['.txt', '.pdf', '.wad']) {
    assert.equal(formats.isScannableRom(extension), false, extension);
  }
});

test('custom and omitted systems affect ROM recognition', () => {
  const nes = defaults.get('nes')!;
  const custom = {
    ...nes,
    id: 'custom',
    extensions: ['.custom', '.zip', '.rom', '.iso', '.bin']
  };
  const catalogue = new SystemCatalogue({ ...defaults.snapshot(), systems: [custom] });
  const formats = new RomFormats(() => catalogue);
  assert.equal(formats.isScannableRom('.custom'), true);
  assert.equal(formats.isScannableRom('.nes'), false);
  assert.equal(formats.isScannableRom('.zip'), true);
  assert.equal(formats.isScannableRom('.rom'), true);
  for (const extension of ['.iso', '.bin']) {
    assert.equal(formats.isScannableRom(extension), true);
  }
});

test('ROM format instances track their own catalogue changes without sharing caches', () => {
  let first = defaults;
  const firstFormats = new RomFormats(() => first);
  const secondFormats = new RomFormats(() => defaults);
  const custom = new SystemCatalogue({
    systems: [{ id: 'custom', name: 'Custom system', manufacturer: null, extensions: ['.custom'] }]
  });
  assert.equal(firstFormats.isScannableRom('.nes'), true);
  first = custom;
  assert.equal(firstFormats.isScannableRom('.nes'), false);
  assert.equal(firstFormats.isScannableRom('.custom'), true);
  assert.equal(secondFormats.isScannableRom('.nes'), true);
  assert.equal(secondFormats.isScannableRom('.custom'), false);
  first = defaults;
  assert.equal(firstFormats.isScannableRom('.custom'), false);
  assert.equal(firstFormats.isScannableRom('.nes'), true);
});

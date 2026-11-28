import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomFormats } from '../../src/main/rom/rom-formats';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

const defaults = createDefaultSystemCatalogue();

test('ROM formats distinguish direct ROMs, inventory-only formats and archives', () => {
  const formats = new RomFormats(defaults);
  for (const extension of ['.NES', '.ngp', '.rom']) {
    assert.equal(formats.isDirectRom(extension), true);
    assert.equal(formats.isScannableRom(extension), true);
  }
  for (const extension of ['.iso', '.pbp', '.cue', '.ZIP', '.7z', '.rar']) {
    assert.equal(formats.isDirectRom(extension), false);
    assert.equal(formats.isScannableRom(extension), true);
  }
  assert.equal(formats.isScannableRom('.txt'), false);
});

test('custom and disabled formats affect recognition without allowing direct archive hashing', () => {
  const nes = defaults.get('nes')!;
  const custom = {
    ...nes,
    id: 'custom',
    scanning: { directories: ['custom'], extensions: ['.custom', '.zip'] },
    identification: { extensions: ['.custom', '.zip'] }
  };
  const formats = new RomFormats(
    new SystemCatalogue({ ...defaults.snapshot(), systems: [{ ...nes, enabled: false }, custom] })
  );
  assert.equal(formats.isDirectRom('.custom'), true);
  assert.equal(formats.isScannableRom('.custom'), true);
  assert.equal(formats.isScannableRom('.nes'), false);
  assert.equal(formats.isDirectRom('.nes'), false);
  assert.equal(formats.isDirectRom('.zip'), false);
});

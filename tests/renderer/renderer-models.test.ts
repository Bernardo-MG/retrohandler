import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import retroPieMappings from '../../src/main/plugins/implementations/retropie/default-mappings.json';
import { defaultSettings } from '../../src/settings/default-settings';
import {
  mappingRows,
  normalizedOverrides,
  validPreferences
} from '../../src/renderer/features/export/export-model';
import { formatBytes, formatSize } from '../../src/renderer/utils/format-size';

test('export preferences drop empty overrides and reject invalid transport values', () => {
  const initial = defaultSettings().export;
  const value = { ...initial, overrides: { nes: 'nes', snes: '' } };
  assert.deepEqual(normalizedOverrides(value.overrides), { nes: 'nes' });
  assert.deepEqual(validPreferences(value), { ...initial, overrides: { nes: 'nes' } });
  for (const invalid of ['bad\0value', 'bad\nvalue', 'a'.repeat(257)]) {
    assert.equal(validPreferences({ ...initial, overrides: { nes: invalid } }), null);
  }
  assert.equal(validPreferences({ ...initial, overrides: { ['__proto__']: 'nes' } }), null);
  const opaque = { ...initial, overrides: { nes: 'NES / Arcade', snes: 'con' } };
  assert.deepEqual(validPreferences(opaque), opaque);
});

test('system mapping respects empty draft edits, overrides and default mappings', () => {
  assert.deepEqual(
    mappingRows(
      ['nes', 'snes', 'constructor', 'unknown'],
      {
        snes: 'custom',
        unknown: ''
      },
      createDefaultSystemCatalogue().snapshot(),
      retroPieMappings
    ),
    [
      { systemId: 'nes', name: 'Nintendo Entertainment System', folder: 'nes' },
      { systemId: 'snes', name: 'Super Nintendo', folder: 'custom' },
      { systemId: 'constructor', name: 'constructor', folder: '' },
      { systemId: 'unknown', name: 'unknown', folder: '' }
    ]
  );
});

test('display formatting preserves existing library and settings units', () => {
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(1073741824), '1.00 GB');
  assert.equal(formatSize(1024), '1.0 KiB');
  assert.equal(formatSize(1048576), '1.00 MiB');
});

test('system mapping displays exporter configuration without RetroPie-specific restrictions', () => {
  const mapping = 'Nintendo / NES';
  assert.deepEqual(mappingRows(['nes'], {}, createDefaultSystemCatalogue().snapshot(), { nes: mapping }), [
    { systemId: 'nes', name: 'Nintendo Entertainment System', folder: mapping }
  ]);
});

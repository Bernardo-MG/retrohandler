import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import retroPieMappings from '../../src/main/plugins/implementations/retropie/default-mappings.json';
import type { RomSourceInfo, LibraryEntry, LibraryPreferences } from '../../src/shared';
import { defaultSettings } from '../../src/settings/default-settings';
import {
  systemPreferences,
  latestDetails,
  libraryQuery,
  libraryStatistics,
  pagination,
  samePreferences
} from '../../src/renderer/features/library/library-model';
import {
  initialMetadata,
  cleanTitle,
  manualMetadata
} from '../../src/renderer/features/metadata/metadata-model';
import {
  mappingRows,
  normalizedOverrides,
  validPreferences
} from '../../src/renderer/features/export/export-model';
import { formatBytes, formatSize } from '../../src/renderer/utils/format-size';

const preferences: LibraryPreferences = {
  search: 'mario',
  systemId: 'nes',
  sort: 'bytes',
  descending: true,
  identification: 'verified',
  view: 'grid'
};

function romSource(rootPath: string, gameCount: number): RomSourceInfo {
  return { rootPath, systemId: 'nes', gameCount, scannedAt: '2026-01-01', ignored: 0, warningCount: 0 };
}
function game(source = 'C:/roms', filename = 'game.nes'): LibraryEntry {
  return {
    id: `${source}/${filename}`,
    source,
    folder: source,
    filename,
    name: 'Example (USA) [!]',
    systemId: 'nes',
    sourceSystemId: 'nes',
    bytes: 42
  };
}

test('changing systems clears system-specific filters but retains sort and view', () => {
  const changed = systemPreferences(preferences, 'snes');
  assert.deepEqual(changed, {
    search: '',
    systemId: 'snes',
    sort: 'bytes',
    descending: true,
    identification: null,
    view: 'grid'
  });
  assert.equal(preferences.search, 'mario');
  assert.equal(samePreferences(preferences, { ...preferences }), true);
  assert.equal(samePreferences(preferences, changed), false);
  assert.equal(samePreferences(preferences, { ...preferences, view: 'list' }), false);
});

test('library query uses the debounced search and does not send view preferences', () => {
  assert.deepEqual(libraryQuery(preferences, 'mar', 100), {
    search: 'mar',
    systemId: 'nes',
    sort: 'bytes',
    descending: true,
    identification: 'verified',
    offset: 100,
    limit: 100
  });
});

test('library statistics report ROM counts and directory counts per system', () => {
  const romSources = [romSource('C:/roms', 4), romSource('D:/games', 10)];
  const systems = [
    { systemId: 'nes', count: 3 },
    { systemId: 'snes', count: 1 }
  ];
  assert.deepEqual(libraryStatistics(romSources, systems, 'nes'), {
    selectedCount: 3,
    systemCount: 2,
    directoryCount: 2
  });
  assert.deepEqual(libraryStatistics([], [], null), {
    selectedCount: 0,
    systemCount: 0,
    directoryCount: 0
  });
});

test('metadata details refresh by ROM ID', () => {
  const selected = game();
  const updated = { ...selected, name: 'Updated' };
  const other = { ...game('D:/games'), name: 'Other source' };
  assert.equal(latestDetails({ items: [other, updated], total: 2 }, selected), updated);
  assert.equal(latestDetails({ items: [other], total: 1 }, selected), selected);
  assert.equal(latestDetails({ items: [], total: 0 }, null), null);
});

test('table and gallery share correct empty, partial-page and loading pagination', () => {
  assert.deepEqual(pagination(0, 0, 100, false), {
    range: '0',
    previousOffset: 0,
    nextOffset: 100,
    previousDisabled: true,
    nextDisabled: true
  });
  assert.deepEqual(pagination(125, 100, 100, false), {
    range: '101–125',
    previousOffset: 0,
    nextOffset: 200,
    previousDisabled: false,
    nextDisabled: true
  });
  assert.equal(pagination(250, 100, 100, true).previousDisabled, true);
  assert.equal(pagination(250, 100, 100, true).nextDisabled, true);
  assert.equal(pagination(250, 100, 100, false).nextDisabled, false);
});

test('metadata starts from existing data or identified title and cleans search titles', () => {
  const entry = { ...game(), identifiedTitle: 'Matched (USA) [!]' };
  assert.equal(initialMetadata(entry).title, 'Matched (USA) [!]');
  assert.equal(cleanTitle(entry), 'Matched');
  const metadata = {
    ...initialMetadata(entry),
    romId: entry.id,
    title: 'Saved'
  };
  assert.equal(initialMetadata({ ...entry, metadata }), metadata);
});

test('manual metadata preserves artwork and clears provider match details', () => {
  const existing = {
    ...initialMetadata(game()),
    provider: 'launchbox' as const,
    providerId: '4',
    providerSlug: 'example',
    artworkId: 'cover.png'
  };
  const result = manualMetadata(existing, 'nes');
  assert.equal(result.artworkId, 'cover.png');
  assert.equal(result.provider, 'manual');
  assert.equal(result.providerId, null);
  assert.equal(result.providerSlug, null);
  assert.equal(result.systemOverride, 'nes');
  assert.equal(manualMetadata(existing, '').systemOverride, null);
  assert.equal(existing.provider, 'launchbox');
});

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
  assert.deepEqual(
    mappingRows(['nes'], {}, createDefaultSystemCatalogue().snapshot(), { nes: mapping }),
    [{ systemId: 'nes', name: 'Nintendo Entertainment System', folder: mapping }]
  );
});

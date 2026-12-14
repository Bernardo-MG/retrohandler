import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { GameMetadataInput } from '../../src/contracts/metadata';
import { defaultSettings } from '../../src/settings/default-settings';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { SettingsController } from '../../src/renderer/features/settings/SettingsController';
import { systemName } from '../../src/renderer/utils/system-name';
import { createDefaultSystemCatalogue } from '../../src/main/systems';

const entry: LibraryEntry = {
  id: 'rom',
  source: '/roms',
  folder: '/roms',
  filename: 'game.nes',
  name: 'Game',
  systemId: 'nes',
  sourceSystemId: 'nes',
  bytes: 42
};
const unexpected = async (): Promise<never> => assert.fail('Unexpected API call');

function metadataController() {
  return new MetadataController(
    {
      listMetadataProviders: async () => assert.fail('Unexpected provider listing'),
      listArtworkProviders: async () => assert.fail('Unexpected artwork provider listing'),
      listMetadataCatalogueProviders: async () => assert.fail('Unexpected catalogue listing'),
      getMetadataCatalogueStatus: async () => 'available',
      findArtwork: async () => assert.fail('Unexpected artwork lookup'),
      searchMetadata: unexpected,
      applyMetadataCandidate: unexpected,
      refreshMetadataCatalogue: unexpected,
      cancelMetadataCatalogueUpdate: unexpected,
      searchCovers: unexpected,
      metadataSave: unexpected,
      onMetadataCatalogueProgress: () => () => {}
    },
    entry,
    defaultSettings().metadata
  );
}

describe('Metadata editor state', () => {
  it('preserves unsaved changes for refreshed rows but resets when game identity changes', () => {
    const controller = metadataController();
    controller.set('title', 'Unsaved title');
    controller.setQuery('Search');
    controller.setCoverQuery('Cover search');
    controller.setSystemOverride('snes');
    controller.selectCover('cover');
    const draft = controller.getSnapshot();
    controller.resetForNewGame({ ...entry, name: 'Refreshed row' });
    assert.equal(controller.getSnapshot(), draft);
    controller.resetForNewGame({ ...entry, id: 'other', filename: 'other.nes', name: 'Other game' });
    const state = controller.getSnapshot();
    assert.equal(state.form.title, 'Other game');
    assert.equal(state.form.artworkId, null);
    assert.equal(state.query, 'Other game');
    assert.equal(state.coverQuery, 'Other game');
    assert.equal(state.systemOverride, '');
  });

  it('saves manual edits, selected artwork, and a normalized system override', async () => {
    let saved: GameMetadataInput | undefined;
    let completed = 0;
    const controller = new MetadataController(
      {
        listMetadataProviders: async () => assert.fail('Unexpected provider listing'),
        listArtworkProviders: async () => assert.fail('Unexpected artwork provider listing'),
        listMetadataCatalogueProviders: async () => assert.fail('Unexpected catalogue listing'),
        getMetadataCatalogueStatus: async () => 'available',
        findArtwork: async () => assert.fail('Unexpected artwork lookup'),
        searchMetadata: unexpected,
        applyMetadataCandidate: unexpected,
        refreshMetadataCatalogue: unexpected,
        cancelMetadataCatalogueUpdate: unexpected,
        searchCovers: unexpected,
        metadataSave: async (target, input) => {
          assert.deepEqual(target, { romId: entry.id });
          saved = input;
          return { ...input, ...target, artworkId: input.artworkId ?? null };
        },
        onMetadataCatalogueProgress: () => () => {}
      },
      entry,
      defaultSettings().metadata
    );
    controller.set('title', 'Edited');
    controller.setSystemOverride('snes');
    controller.selectCover('cover');
    await controller.save(entry, () => {
      completed++;
    });
    assert.equal(saved?.title, 'Edited');
    assert.equal(saved?.provider, 'manual');
    assert.equal(saved?.systemOverride, 'snes');
    assert.equal(saved?.artworkId, 'cover');
    assert.equal(completed, 1);
    assert.equal(controller.getSnapshot().busy, false);
    assert.equal(controller.getSnapshot().error, '');
  });
});

describe('Settings draft', () => {
  it('edits independent preferences without mutating the original settings', () => {
    const initial = defaultSettings();
    const controller = new SettingsController(
      {
        getSettings: async () => assert.fail('Unexpected settings read'),
        getStorageInfo: unexpected,
        chooseExportFolder: unexpected,
        cleanupArtworkCache: unexpected,
        saveSettings: unexpected,
        resetSettings: unexpected
      },
      initial
    );
    controller.updateLibrary({ search: 'Mario', systemId: 'nes' });
    controller.clearFilters();
    controller.changeTheme('light');
    controller.changeArtwork(false);
    controller.clearDestination();
    controller.clearMappings();
    controller.changeMetadataStart('launchbox');
    controller.changeMetadataArtwork('saved-only');
    controller.requestReset();
    assert.equal(controller.getSnapshot().confirmReset, true);
    controller.cancelReset();
    const { draft, confirmReset } = controller.getSnapshot();
    assert.equal(confirmReset, false);
    assert.equal(draft.library.systemId, 'nes');
    assert.equal(draft.library.search, '');
    assert.equal(draft.appearance.theme, 'light');
    assert.equal(draft.export.includeArtwork, false);
    assert.equal(draft.export.destination, '');
    assert.deepEqual(draft.export.overrides, {});
    assert.equal(draft.metadata.startWith, 'launchbox');
    assert.equal(draft.metadata.artwork, 'saved-only');
    assert.deepEqual(initial, defaultSettings());
  });
});

it('resolves system display names by ID, including duplicate names and catalogue renames', () => {
  const catalogue = createDefaultSystemCatalogue().snapshot();
  const nes = catalogue.systems.find((system) => system.id === 'nes')!;
  assert.equal(systemName(catalogue.systems, 'nes'), nes.name);
  assert.equal(systemName([{ ...nes, name: 'Renamed NES' }], 'nes'), 'Renamed NES');
  const systems = [
    { ...nes, id: 'other' },
    { ...nes, name: 'Renamed NES' }
  ];
  assert.equal(systemName(systems, 'other'), nes.name);
  assert.equal(systemName(systems, 'nes'), 'Renamed NES');
  assert.equal(systemName([], 'missing'), 'missing');
});

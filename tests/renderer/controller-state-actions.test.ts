import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSettings } from '../../src/contracts/settings/default-settings';
import { SettingsController } from '../../src/renderer/settings/SettingsController';
import { systemName } from '../../src/renderer/utils/system-name';
import { createDefaultSystemCatalogue } from '../../src/main/systems';

const unexpected = async (): Promise<never> => assert.fail('Unexpected API call');

describe('Settings draft', () => {
  it('edits independent preferences without mutating the original settings', () => {
    const initial = defaultSettings();
    const controller = new SettingsController(
      {
        getSettings: async () => assert.fail('Unexpected settings read'),
        clearMetadataCatalogue: async () => assert.fail('Unexpected catalogue cleanup'),
        openStorageFolder: unexpected,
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

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSettings } from '../../src/contracts/settings/default-settings';
import { SettingsController } from '../../src/renderer/settings/SettingsController';

const reject = async (): Promise<never> => {
  throw new Error('Unavailable');
};

describe('SettingsController', () => {
  it('surfaces storage and reset failures without leaving the dialog busy', async () => {
    const controller = new SettingsController(
      {
        getSettings: async () => assert.fail('Unexpected settings read'),
        clearMetadataCatalogue: async () => assert.fail('Unexpected catalogue cleanup'),
        openStorageFolder: reject,
        getStorageInfo: reject,
        chooseExportFolder: reject,
        cleanupArtworkCache: reject,
        saveSettings: reject,
        resetSettings: reject
      },
      defaultSettings()
    );

    await controller.refreshStorage();
    assert.equal(controller.getSnapshot().storageLoading, false);
    assert.equal(controller.getSnapshot().storage, null);
    assert.match(controller.getSnapshot().storageError, /Unavailable/);
    await controller.cleanup();
    assert.equal(controller.getSnapshot().busy, false);
    await controller.chooseDestination();
    assert.match(controller.getSnapshot().error, /Unavailable/);
    await controller.reset(() => assert.fail('Unexpected reset'));
    assert.equal(controller.getSnapshot().busy, false);
    assert.match(controller.getSnapshot().error, /Unavailable/);
  });
});

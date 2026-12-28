import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SettingsController } from '../../src/renderer/settings/SettingsController';

const reject = async (): Promise<never> => {
  throw new Error('Unavailable');
};

describe('SettingsController', () => {
  it('surfaces storage operation failures without leaving the dialog busy', async () => {
    const controller = new SettingsController({
      clearMetadataCatalogue: async () => assert.fail('Unexpected catalogue cleanup'),
      openStorageFolder: reject,
      getStorageInfo: reject,
      cleanupArtworkCache: reject
    });

    await controller.refreshStorage();
    assert.equal(controller.getSnapshot().storageLoading, false);
    assert.equal(controller.getSnapshot().storage, null);
    assert.match(controller.getSnapshot().storageError, /Unavailable/);
    await controller.cleanup();
    assert.equal(controller.getSnapshot().busy, false);
    await controller.openStorageFolder();
    assert.equal(controller.getSnapshot().busy, false);
    assert.match(controller.getSnapshot().storageError, /Unavailable/);
  });
});

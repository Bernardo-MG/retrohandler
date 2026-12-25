import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SystemCatalogueDefinition } from '../../src/contracts/systems';
import { SystemManagementController } from '../../src/renderer/features/systems/SystemManagementController';

const defaults: SystemCatalogueDefinition = {
  systems: [{ id: 'nes', name: 'NES', manufacturer: null, extensions: ['.nes'] }]
};
const snapshot = { catalogue: defaults, warning: null };

test('system management loads, edits, discards, saves and resets catalogue snapshots', async () => {
  const controller = new SystemManagementController({
    getSystemConfiguration: async () => snapshot,
    saveSystemConfiguration: async (catalogue) => ({ catalogue, warning: null }),
    resetSystemConfiguration: async () => snapshot
  });
  await controller.load();
  assert.equal(controller.getSnapshot().selected, 'nes');
  controller.add();
  const added = controller.getSnapshot().draft!.systems[1];
  assert.equal(controller.getSnapshot().selected, added.id);
  controller.changeSystem({ ...added, name: 'Edited' });
  assert.equal(controller.getSnapshot().draft!.systems[1].name, 'Edited');
  controller.discard();
  assert.equal(controller.getSnapshot().draft, defaults);
  assert.equal(controller.getSnapshot().selected, 'nes');
  controller.add();
  await controller.save();
  assert.equal(controller.getSnapshot().saved!.systems.length, 2);
  assert.equal(controller.getSnapshot().busy, false);
  controller.requestReset();
  assert.equal(controller.getSnapshot().confirmReset, true);
  controller.cancelReset();
  assert.equal(controller.getSnapshot().confirmReset, false);
  controller.requestReset();
  await controller.reset();
  assert.equal(controller.getSnapshot().draft, defaults);
  assert.equal(controller.getSnapshot().confirmReset, false);
});

test('failed writes retain the draft and aborted loads do not publish state', async () => {
  const controller = new SystemManagementController({
    getSystemConfiguration: async () => snapshot,
    saveSystemConfiguration: async () => {
      throw new Error('write failed');
    },
    resetSystemConfiguration: async () => snapshot
  });
  const abort = new AbortController();
  abort.abort();
  await controller.load(abort.signal);
  assert.equal(controller.getSnapshot().draft, null);
  await controller.load();
  controller.add();
  const draft = controller.getSnapshot().draft;
  await controller.save();
  assert.equal(controller.getSnapshot().draft, draft);
  assert.match(controller.getSnapshot().error, /write failed/);
  assert.equal(controller.getSnapshot().busy, false);
});

test('older system loads cannot replace a newer snapshot or an edited draft', async () => {
  const pending: Array<(value: typeof snapshot) => void> = [];
  const controller = new SystemManagementController({
    getSystemConfiguration: () => new Promise((resolve) => pending.push(resolve)),
    saveSystemConfiguration: async (catalogue) => ({ catalogue, warning: null }),
    resetSystemConfiguration: async () => snapshot
  });
  const older = controller.load();
  const newer = controller.load();
  pending[1](snapshot);
  await newer;
  pending[0]({ catalogue: { systems: [] }, warning: null });
  await older;
  assert.equal(controller.getSnapshot().selected, 'nes');
  const refresh = controller.load();
  controller.add();
  pending[2](snapshot);
  await refresh;
  assert.equal(controller.isDirty(), true);
  assert.equal(controller.getSnapshot().draft?.systems.length, 2);
});

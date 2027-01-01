import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopApi } from '../../src/contracts/desktop-api';
import type { RomMetadataDetails } from '../../src/contracts/metadata/rom-metadata';
import { RomDetailController } from '../../src/renderer/library/RomDetailController';

const detail = { romId: 'rom', systemId: 'nes', title: 'Game' } as RomMetadataDetails;

test('closing a release invalidates a pending detail request', async () => {
  let resolve!: (value: RomMetadataDetails) => void;
  const api = {
    getRomMetadata: () =>
      new Promise<RomMetadataDetails>((done) => {
        resolve = done;
      }),
    getRomEntryPoints: async () => [],
    getRomDisks: async () => [],
    getRomIdentification: async () => null,
    getRomValidations: async () => [],
    listRomArtworks: async () => []
  } as unknown as DesktopApi;
  const controller = new RomDetailController(api);
  const pending = controller.open('rom');
  controller.close();
  resolve(detail);
  await pending;
  assert.equal(controller.getSnapshot().detail, null);
});

test('removing the open release clears detail state', async () => {
  const api = {
    getRomMetadata: async () => detail,
    getRomEntryPoints: async () => [],
    getRomDisks: async () => [],
    getRomIdentification: async () => null,
    getRomValidations: async () => [],
    listRomArtworks: async () => []
  } as unknown as DesktopApi;
  const controller = new RomDetailController(api);
  await controller.open('rom');
  controller.afterRemoval(['other']);
  assert.equal(controller.getSnapshot().detail, detail);
  controller.afterRemoval(['rom']);
  assert.equal(controller.getSnapshot().detail, null);
});

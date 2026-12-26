import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExporterApi } from '../../src/contracts/plugins/export';
import { ExportController } from '../../src/renderer/features/export/ExportController';

function statistics(...ids: string[]) {
  const counts = { romCount: 1, groupedRomCount: 0, gameCount: 0, fileCount: 1, bytes: 1 };
  return {
    total: { ...counts, romCount: ids.length, fileCount: ids.length, bytes: ids.length },
    systems: ids.map((systemId) => ({ ...counts, systemId }))
  };
}

test('switching exporters uses independent export mappings', async () => {
  const runs: Parameters<ExporterApi['prepareExport']>[] = [];
  const controller = new ExportController(
    {
      getLibraryStatistics: async () => statistics(),
      listExporters: async () => assert.fail('Unexpected exporter listing'),
      chooseExportFolder: async () => null,
      prepareExport: async (id, options) => {
        runs.push([id, options]);
        return { preparationId: id, exportableRoms: 1, skippedRoms: 0, warnings: [], collisions: [] };
      },
      runExport: async () => ({ copied: 0 }),
      discardExport: async () => {}
    },
    'nes',
    { destination: '/export', includeArtwork: false, overrides: { nes: 'first' }, exporterId: 'first' }
  );
  await controller.run('nes', 'second');
  assert.equal(runs.length, 0);
  await controller.run('nes');
  controller.selectExporter('second');
  assert.equal(controller.getSnapshot().completed, null);
  assert.deepEqual(controller.getSnapshot().overrides, {});
  controller.changeMapping('nes', 'second');
  await controller.run('nes');
  assert.deepEqual(
    runs.map(([id]) => id),
    ['first', 'second']
  );
  assert.deepEqual(runs[0][1].overrides, { nes: 'first' });
  assert.deepEqual(runs[1][1].overrides, { nes: 'second' });
  controller.selectExporter('');
  await controller.run('nes');
  assert.match(controller.getSnapshot().error, /Choose an exporter/);
  assert.equal(runs.length, 2);
});

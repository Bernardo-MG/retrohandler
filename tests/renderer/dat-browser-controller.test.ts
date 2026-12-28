import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatBrowserController } from '../../src/renderer/dats/DatBrowserController';
import type { DatCoverage } from '../../src/contracts/dat-browse';
import { COMPLETENESS_STATUSES } from '../../src/contracts/identification';

const coverage = Object.fromEntries(COMPLETENESS_STATUSES.map((status) => [status, 0])) as DatCoverage;

test('DAT browsing forwards queries and reports missing reference games', async () => {
  const query = { datId: 4, search: 'Mario', coverage: undefined, offset: 50, limit: 50 };
  const page = { items: [], total: 0 };
  const controller = new DatBrowserController({
    getDatCoverage: async (id) => {
      assert.equal(id, 4);
      return coverage;
    },
    queryDatGames: async (value) => {
      assert.deepEqual(value, query);
      return page;
    },
    getDatGame: async (id) => {
      assert.equal(id, 7);
      return null;
    }
  });
  await controller.loadCoverage(4);
  assert.deepEqual(controller.getSnapshot().coverage, coverage);
  controller.changeQuery({ search: 'Mario', offset: 50 });
  await controller.loadPage(4);
  assert.deepEqual(controller.getSnapshot().page, page);
  await controller.setSelected(7);
  assert.equal(controller.getSnapshot().detailError, 'Reference game no longer exists.');
  controller.changeQuery({ search: 'Zelda' });
  assert.equal(controller.getSnapshot().selected, null);
  assert.equal(controller.getSnapshot().offset, 0);
  controller.dispose();
  assert.deepEqual(await controller.assignedCoverage([{ id: 4 }]), { 4: coverage });
  assert.deepEqual(await controller.assignedCoverage([]), {});
});

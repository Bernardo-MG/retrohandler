import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatBrowserController } from '../../src/renderer/dats/DatBrowserController';
import type { DatCoverage } from '../../src/contracts/dat-browse';
import { DAT_COVERAGE_STATUSES } from '../../src/contracts/dat-browse';

const coverage = Object.fromEntries(DAT_COVERAGE_STATUSES.map((status) => [status, 0])) as DatCoverage;

test('DAT browsing forwards queries and reports missing reference games', async () => {
  const queries: unknown[] = [];
  const page = { items: [], total: 0 };
  const controller = new DatBrowserController({
    getDatCoverage: async (id) => {
      assert.equal(id, 4);
      return coverage;
    },
    queryDatGames: async (value) => {
      queries.push(value);
      return page;
    },
    getDatGame: async (id) => {
      assert.equal(id, 7);
      return null;
    }
  });
  await controller.loadCoverage(4);
  assert.deepEqual(controller.getSnapshot().coverage, coverage);
  await controller.changeQuery(4, { search: 'Mario', offset: 50 });
  assert.deepEqual(queries, [{ datId: 4, search: 'Mario', coverage: undefined, offset: 50, limit: 50 }]);
  assert.deepEqual(controller.getSnapshot().page, page);
  await controller.setSelected(7);
  assert.equal(controller.getSnapshot().detailError, 'Reference game no longer exists.');
  await controller.changeQuery(4, { search: 'Zelda' });
  assert.deepEqual(queries[1], { datId: 4, search: 'Zelda', coverage: undefined, offset: 0, limit: 50 });
  assert.equal(controller.getSnapshot().selected, null);
  assert.equal(controller.getSnapshot().offset, 0);
  controller.dispose();
  assert.deepEqual(await controller.assignedCoverage([{ id: 4 }]), { 4: coverage });
  assert.deepEqual(await controller.assignedCoverage([]), {});
});

test('matching refreshes coverage and the first page once from any offset', async () => {
  const queries: unknown[] = [];
  let coverageCalls = 0;
  const controller = new DatBrowserController({
    getDatCoverage: async () => {
      coverageCalls++;
      return coverage;
    },
    queryDatGames: async (query) => {
      queries.push(query);
      return { items: [], total: 0 };
    },
    getDatGame: async () => null
  });
  await controller.changeQuery(4, { search: 'Mario', filter: 'verified', offset: 50 });
  for (const offset of [50, 0]) {
    assert.equal(controller.getSnapshot().offset, offset);
    queries.length = 0;
    coverageCalls = 0;
    await controller.refreshAfterMatch(4);
    assert.equal(coverageCalls, 1);
    assert.deepEqual(queries, [{ datId: 4, search: 'Mario', coverage: 'verified', offset: 0, limit: 50 }]);
    assert.equal(controller.getSnapshot().offset, 0);
  }
});

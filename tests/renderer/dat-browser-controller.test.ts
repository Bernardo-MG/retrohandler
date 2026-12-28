import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatBrowserController } from '../../src/renderer/dats/DatBrowserController';
import type { DatCoverage } from '../../src/contracts/dat-browse';
import { COMPLETENESS_STATUSES } from '../../src/contracts/identification';

const coverage = Object.fromEntries(COMPLETENESS_STATUSES.map((status) => [status, 0])) as DatCoverage;

test('DAT browsing forwards queries and reports missing reference games', async () => {
  const query = { datId: 4, search: 'Mario', offset: 50, limit: 50 };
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
  assert.deepEqual(await controller.coverage(4), coverage);
  assert.deepEqual(await controller.page(query), page);
  assert.deepEqual(await controller.detail(7), { detail: null, error: 'Reference game no longer exists.' });
  assert.deepEqual(await controller.assignedCoverage([{ id: 4 }]), { 4: coverage });
  assert.deepEqual(await controller.assignedCoverage([]), {});
});

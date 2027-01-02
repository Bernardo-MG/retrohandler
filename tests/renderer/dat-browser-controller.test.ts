import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatBrowserController } from '../../src/renderer/dats/DatBrowserController';

test('DAT browsing forwards queries and reports missing reference games', async () => {
  const queries: unknown[] = [];
  const page = { items: [], total: 0 };
  const controller = new DatBrowserController({
    queryDatGames: async (value) => {
      queries.push(value);
      return page;
    },
    getDatGame: async (id) => {
      assert.equal(id, 7);
      return null;
    }
  });
  await controller.changeQuery(4, { search: 'Mario', offset: 50 });
  assert.deepEqual(queries, [{ datId: 4, search: 'Mario', offset: 50, limit: 50 }]);
  assert.deepEqual(controller.getSnapshot().page, page);
  await controller.setSelected(7);
  assert.equal(controller.getSnapshot().detailError, 'Reference game no longer exists.');
  await controller.changeQuery(4, { search: 'Zelda' });
  assert.deepEqual(queries[1], { datId: 4, search: 'Zelda', offset: 0, limit: 50 });
  assert.equal(controller.getSnapshot().selected, null);
  assert.equal(controller.getSnapshot().offset, 0);
  controller.dispose();
});

test('DAT browsing loads reference details and ignores an outdated selection', async () => {
  const game = { id: 8, datId: 4, name: 'Game', parentId: null, entries: [] };
  let finish!: (value: typeof game | null) => void;
  const controller = new DatBrowserController({
    queryDatGames: async () => ({ items: [], total: 0 }),
    getDatGame: (id) =>
      id === 8
        ? Promise.resolve(game)
        : new Promise((resolve) => {
            finish = resolve;
          })
  });
  const outdated = controller.setSelected(7);
  await controller.setSelected(8);
  finish(null);
  await outdated;
  assert.deepEqual(controller.getSnapshot().detail, game);
  assert.equal(controller.getSnapshot().detailError, '');
  await controller.changeQuery(4, { search: 'Other' });
  assert.equal(controller.getSnapshot().detail, null);
  assert.equal(controller.getSnapshot().selected, null);
});

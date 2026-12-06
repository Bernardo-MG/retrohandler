import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SystemCount } from '../../src/shared';
import type { ExportReceipt } from '../../src/contracts/plugins/export';
import { ExportController } from '../../src/renderer/features/export/ExportController';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fixture(api: Partial<ConstructorParameters<typeof ExportController>[0]> = {}) {
  return new ExportController(
    {
      listSystems: async () => [],
      chooseExportFolder: async () => null,
      runExport: async () => ({ copied: 1 }),
      ...api
    },
    '/a',
    { destination: '/export', includeArtwork: false, overrides: {}, exporterId: 'first' }
  );
}

const signal = () => new AbortController().signal;

test('export discards a pending export after switching away and back to the same collection', async () => {
  const pending = deferred<ExportReceipt>();
  const controller = fixture({ runExport: () => pending.promise });
  const work = controller.run('/a');
  await controller.loadSystems('/b', signal());
  await controller.loadSystems('/a', signal());
  pending.resolve({ copied: 1 });
  await work;
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().busy, false);
});

test('export ignores a rejected export from an earlier collection', async () => {
  const pending = deferred<ExportReceipt>();
  const controller = fixture({ runExport: () => pending.promise });
  const work = controller.run('/a');
  await controller.loadSystems('/b', signal());
  pending.reject(new Error('Old export failed'));
  await work;
  assert.equal(controller.getSnapshot().error, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export does not publish completion for a previous collection', async () => {
  const pending = deferred<ExportReceipt>();
  const controller = fixture({ runExport: () => pending.promise });
  const work = controller.run('/a');
  await controller.loadSystems('/b', signal());
  pending.resolve({ copied: 1 });
  await work;
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().done, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export ignores older system list requests even when their collection matches again', async () => {
  const old = deferred<SystemCount[]>();
  let calls = 0;
  const controller = fixture({
    listSystems: () => (++calls === 1 ? old.promise : Promise.resolve([{ system: 'New', count: 1 }]))
  });
  const work = controller.loadSystems('/a', signal());
  await controller.loadSystems('/b', signal());
  await controller.loadSystems('/a', signal());
  old.resolve([{ system: 'Old', count: 1 }]);
  await work;
  assert.deepEqual(controller.getSnapshot().systems, ['New']);
});

test('export rejects stale selection arguments and clears completion after editing options', async () => {
  let runs = 0;
  const controller = fixture({
    runExport: async () => {
      runs++;
      return { copied: 1 };
    }
  });
  await controller.run('/b');
  await controller.run('/a', 'second');
  assert.equal(runs, 0);
  await controller.run('/a');
  assert.ok(controller.getSnapshot().completed);
  controller.changeArtwork(true);
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().done, '');
});

test('export ignores a destination picker result after switching collections', async () => {
  const pending = deferred<string | null>();
  const controller = fixture({ chooseExportFolder: () => pending.promise });
  const work = controller.choose();
  await controller.loadSystems('/b', signal());
  pending.resolve('/other-export');
  await work;
  assert.equal(controller.getSnapshot().destination, '/export');
  assert.equal(controller.getSnapshot().busy, false);
});

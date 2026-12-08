import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SystemCount } from '../../src/shared';
import type { ExportReceipt, ExportReview } from '../../src/contracts/plugins/export';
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
      prepareExport: async () => review(),
      discardExport: async () => {},
      runExport: async () => ({ copied: 1 }),
      ...api
    },
    '/a',
    { destination: '/export', includeArtwork: false, overrides: {}, exporterId: 'first' }
  );
}

const signal = () => new AbortController().signal;
const collision = {
  path: 'roms/nes/game.zip',
  candidates: [
    { id: 'first', source: '/a', path: '/a/one/Game.zip' },
    { id: 'second', source: '/a', path: '/a/two/Game.zip' }
  ]
};
const review = (collisions: ExportReview['collisions'] = []): ExportReview => ({
  preparationId: 'preparation',
  exportableRoms: 1,
  skippedRoms: collisions.length,
  warnings: [],
  collisions
});

test('export discards a pending export after switching away and back to the same collection', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('/a');
  await started.promise;
  await controller.loadSystems('/b', signal());
  await controller.loadSystems('/a', signal());
  pending.resolve({ copied: 1 });
  await work;
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().busy, false);
});

test('export ignores a rejected export from an earlier collection', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('/a');
  await started.promise;
  await controller.loadSystems('/b', signal());
  pending.reject(new Error('Old export failed'));
  await work;
  assert.equal(controller.getSnapshot().error, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export does not publish completion for a previous collection', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('/a');
  await started.promise;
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
    listSystems: () => (++calls === 1 ? old.promise : Promise.resolve([{ systemId: 'new', count: 1 }]))
  });
  const work = controller.loadSystems('/a', signal());
  await controller.loadSystems('/b', signal());
  await controller.loadSystems('/a', signal());
  old.resolve([{ systemId: 'old', count: 1 }]);
  await work;
  assert.deepEqual(controller.getSnapshot().systems, ['new']);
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

test('export ignores a destination picker result after switching romSources', async () => {
  const pending = deferred<string | null>();
  const controller = fixture({ chooseExportFolder: () => pending.promise });
  const work = controller.choose();
  await controller.loadSystems('/b', signal());
  pending.resolve('/other-export');
  await work;
  assert.equal(controller.getSnapshot().destination, '/export');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export automatically prepares and resumes after every collision is resolved', async () => {
  let preparations = 0;
  let runs = 0;
  const controller = fixture({
    prepareExport: async () => {
      preparations++;
      return review([collision]);
    },
    runExport: async (id, selections) => {
      runs++;
      assert.equal(id, 'preparation');
      assert.deepEqual(selections, { [collision.path]: 'second' });
      return { copied: 1, skippedRoms: 1 };
    }
  });
  await controller.run('/a');
  assert.deepEqual(controller.getSnapshot().review?.collisions, [collision]);
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  assert.equal(runs, 0);
  await controller.run('/a');
  assert.match(controller.getSnapshot().error, /Resolve all filename collisions/);
  controller.selectCollisionRom(collision.path, 'invalid');
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  controller.selectCollisionRom(collision.path, 'second');
  await controller.run('/a');
  assert.equal(preparations, 1);
  assert.equal(runs, 1);
  assert.equal(controller.getSnapshot().completed?.skippedRoms, 1);
  assert.equal(controller.getSnapshot().review, null);
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
});

test('editing export options discards the captured preparation and collision selections', async () => {
  const discarded: string[] = [];
  const controller = fixture({
    chooseExportFolder: async () => '/other-export',
    prepareExport: async () => review([collision]),
    discardExport: async (id) => {
      discarded.push(id);
    }
  });
  await controller.run('/a');
  assert.ok(controller.getSnapshot().review);
  controller.selectCollisionRom(collision.path, 'second');
  controller.changeArtwork(true);
  assert.equal(controller.getSnapshot().review, null);
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  await controller.run('/a');
  controller.changeMapping('nes', 'nes');
  assert.equal(controller.getSnapshot().review, null);
  await controller.run('/a');
  await controller.choose();
  assert.equal(controller.getSnapshot().review, null);
  await controller.run('/a');
  controller.selectExporter('second');
  assert.equal(controller.getSnapshot().review, null);
  assert.deepEqual(discarded, Array(4).fill('preparation'));
});

test('preparation results from a previous collection are discarded without executing', async () => {
  const pending = deferred<ExportReview>();
  const discarded: string[] = [];
  const controller = fixture({
    prepareExport: () => pending.promise,
    runExport: async () => assert.fail('Must not execute an obsolete preparation'),
    discardExport: async (id) => {
      discarded.push(id);
    }
  });
  const work = controller.run('/a');
  await controller.loadSystems('/b', signal());
  await controller.loadSystems('/a', signal());
  pending.resolve(review());
  await work;
  assert.deepEqual(discarded, ['preparation']);
  assert.equal(controller.getSnapshot().review, null);
  assert.equal(controller.getSnapshot().busy, false);
});

test('closing the export view discards unresolved conflicts', async () => {
  const discarded: string[] = [];
  const controller = fixture({
    prepareExport: async () => review([collision]),
    discardExport: async (id) => {
      discarded.push(id);
    }
  });
  await controller.run('/a');
  controller.dispose();
  assert.deepEqual(discarded, ['preparation']);
  assert.equal(controller.getSnapshot().review, null);
});

test('conflict-free exports proceed automatically and preparation failures prevent execution', async () => {
  let fail = true;
  let runs = 0;
  const controller = fixture({
    prepareExport: async () => {
      if (fail) throw new Error('Invalid destination');
      return review();
    },
    runExport: async (id, selections) => {
      runs++;
      assert.equal(id, 'preparation');
      assert.deepEqual(selections, {});
      return { copied: 1 };
    }
  });
  await controller.run('/a');
  assert.match(controller.getSnapshot().error, /Invalid destination/);
  assert.equal(runs, 0);
  fail = false;
  await controller.run('/a');
  assert.equal(runs, 1);
  assert.equal(controller.getSnapshot().completed?.copied, 1);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryStatistics } from '../../src/contracts/library-browse';
import type { ExportReceipt, ExportReview } from '../../src/contracts/plugins/export';
import { ExportController } from '../../src/renderer/features/export/ExportController';

function statistics(...ids: string[]) {
  const counts = { romCount: 1, groupedRomCount: 0, gameCount: 0, fileCount: 1, bytes: 1 };
  return {
    total: { ...counts, romCount: ids.length, fileCount: ids.length, bytes: ids.length },
    systems: ids.map((systemId) => ({ ...counts, systemId }))
  };
}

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
      getLibraryStatistics: async () => statistics(),
      listExporters: async () => assert.fail('Unexpected exporter listing'),
      chooseExportFolder: async () => null,
      prepareExport: async () => review(),
      discardExport: async () => {},
      runExport: async () => ({ copied: 1 }),
      ...api
    },
    'nes',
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

test('export discards a pending export after switching away and back to the same system', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('nes');
  await started.promise;
  await controller.loadSystems('snes', signal());
  await controller.loadSystems('nes', signal());
  pending.resolve({ copied: 1 });
  await work;
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().busy, false);
});

test('export ignores a rejected export from an earlier system', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('nes');
  await started.promise;
  await controller.loadSystems('snes', signal());
  pending.reject(new Error('Old export failed'));
  await work;
  assert.equal(controller.getSnapshot().error, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export does not publish completion for a previous system', async () => {
  const pending = deferred<ExportReceipt>();
  const started = deferred<void>();
  const controller = fixture({
    runExport: () => {
      started.resolve();
      return pending.promise;
    }
  });
  const work = controller.run('nes');
  await started.promise;
  await controller.loadSystems('snes', signal());
  pending.resolve({ copied: 1 });
  await work;
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().done, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('export ignores older system list requests even when their system matches again', async () => {
  const old = deferred<LibraryStatistics>();
  let calls = 0;
  const controller = fixture({
    getLibraryStatistics: () => (++calls === 1 ? old.promise : Promise.resolve(statistics('nes')))
  });
  const work = controller.loadSystems('nes', signal());
  await controller.loadSystems('snes', signal());
  await controller.loadSystems('nes', signal());
  old.resolve(statistics('old'));
  await work;
  assert.deepEqual(controller.getSnapshot().systems, ['nes']);
});

test('export rejects stale selection arguments and clears completion after editing options', async () => {
  let runs = 0;
  const controller = fixture({
    runExport: async () => {
      runs++;
      return { copied: 1 };
    }
  });
  await controller.run('snes');
  await controller.run('nes', 'second');
  assert.equal(runs, 0);
  await controller.run('nes');
  assert.ok(controller.getSnapshot().completed);
  controller.changeArtwork(true);
  assert.equal(controller.getSnapshot().completed, null);
  assert.equal(controller.getSnapshot().done, '');
});

test('export ignores a destination picker result after switching systems', async () => {
  const pending = deferred<string | null>();
  const controller = fixture({ chooseExportFolder: () => pending.promise });
  const work = controller.choose();
  await controller.loadSystems('snes', signal());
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
  await controller.run('nes');
  assert.deepEqual(controller.getSnapshot().review?.collisions, [collision]);
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  assert.equal(runs, 0);
  await controller.run('nes');
  assert.match(controller.getSnapshot().error, /Resolve all filename collisions/);
  controller.selectCollisionRom(collision.path, 'invalid');
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  controller.selectCollisionRom(collision.path, 'second');
  await controller.run('nes');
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
  await controller.run('nes');
  assert.ok(controller.getSnapshot().review);
  controller.selectCollisionRom(collision.path, 'second');
  controller.changeArtwork(true);
  assert.equal(controller.getSnapshot().review, null);
  assert.deepEqual(controller.getSnapshot().collisionSelections, {});
  await controller.run('nes');
  controller.changeMapping('nes', 'nes');
  assert.equal(controller.getSnapshot().review, null);
  await controller.run('nes');
  await controller.choose();
  assert.equal(controller.getSnapshot().review, null);
  await controller.run('nes');
  controller.selectExporter('second');
  assert.equal(controller.getSnapshot().review, null);
  assert.deepEqual(discarded, Array(4).fill('preparation'));
});

test('preparation results from a previous system are discarded without executing', async () => {
  const pending = deferred<ExportReview>();
  const discarded: string[] = [];
  const controller = fixture({
    prepareExport: () => pending.promise,
    runExport: async () => assert.fail('Must not execute an obsolete preparation'),
    discardExport: async (id) => {
      discarded.push(id);
    }
  });
  const work = controller.run('nes');
  await controller.loadSystems('snes', signal());
  await controller.loadSystems('nes', signal());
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
  await controller.run('nes');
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
  await controller.run('nes');
  assert.match(controller.getSnapshot().error, /Invalid destination/);
  assert.equal(runs, 0);
  fail = false;
  await controller.run('nes');
  assert.equal(runs, 1);
  assert.equal(controller.getSnapshot().completed?.copied, 1);
});

test('export option changes publish the new selection and discard the review together', async () => {
  const controller = fixture({ prepareExport: async () => review([collision]) });
  await controller.run('nes');
  controller.selectCollisionRom(collision.path, 'second');
  const snapshots: ReturnType<typeof controller.getSnapshot>[] = [];
  const unsubscribe = controller.subscribe(() => snapshots.push(controller.getSnapshot()));
  controller.changeArtwork(true);
  unsubscribe();

  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].includeArtwork, true);
  assert.equal(snapshots[0].review, null);
  assert.deepEqual(snapshots[0].collisionSelections, {});
  assert.equal(snapshots[0].completed, null);
  assert.equal(snapshots[0].error, '');
});

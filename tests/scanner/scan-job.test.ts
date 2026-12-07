import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import type { ScanProgress } from '../../src/shared';
import { ScanJob } from '../../src/main/scanner/scan-job';

test('scan job records completed files and reports consistent counters at the progress interval', () => {
  const root = path.resolve('collection');
  const progress: ScanProgress[] = [];
  const job = new ScanJob(root, { onProgress: (update) => progress.push(update) });
  job.visitDirectory();
  for (let i = 0; i < 48; i++) {
    job.recordFile(path.join(root, `ignored-${i}.txt`), true);
  }
  const filename = path.join(root, 'game.nes');
  job.addGame({ id: 'rom', name: 'Game', system: 'NES', folder: root, filename: 'game.nes', bytes: 1 });
  job.recordFile(filename, false);
  assert.equal(progress.length, 0);
  const failed = path.join(root, 'failed.nes');
  job.warn(failed, new Error('Unreadable'));
  job.recordFile(failed, false);
  assert.deepEqual(progress, [
    { filesVisited: 50, gamesFound: 1, directoriesVisited: 1, ignored: 48, warnings: 1, currentPath: failed }
  ]);
  const result = job.finish();
  assert.equal(result.ignored, 48);
  assert.equal(result.games.length, 1);
  assert.deepEqual(result.warnings, [{ relativePath: 'failed.nes', message: 'Unreadable' }]);
  assert.equal(progress[1].currentPath, root);
  assert.equal(progress[1].filesVisited, 50);
});

test('cancellation from the final progress callback prevents a completed scan result', () => {
  const controller = new AbortController();
  const job = new ScanJob(path.resolve('collection'), {
    signal: controller.signal,
    onProgress: () => controller.abort()
  });
  assert.throws(() => job.finish(), { name: 'AbortError' });
});

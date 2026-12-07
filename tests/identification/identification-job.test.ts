import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IdentificationJob } from '../../src/main/identification/identification-job';
import type { IdentificationProgress, IdentificationResult } from '../../src/shared';

function result(status: IdentificationResult['status'], index: number): IdentificationResult {
  return { romId: String(index), status, fingerprint: null, title: null, datName: null };
}

test('identification job counts every status and publishes independent progress snapshots', () => {
  const progress: IdentificationProgress[] = [];
  const job = new IdentificationJob(11, (update) => progress.push(update));
  const statuses: IdentificationResult['status'][] = [
    'verified',
    'probable',
    'ambiguous',
    'unknown',
    'unsupported',
    'error',
    'pending',
    'verified',
    'verified',
    'unknown',
    'error'
  ];
  statuses.forEach((status, index) => job.recordResult(result(status, index), `game${index}.nes`));
  assert.deepEqual(job.receipt, {
    processed: 11,
    verified: 3,
    probable: 1,
    ambiguous: 1,
    unknown: 2,
    unsupported: 1,
    errors: 2
  });
  assert.equal(job.results.length, 11);
  assert.deepEqual(
    progress.map((update) => update.processed),
    [10, 11]
  );
  assert.equal(progress[0].errors, 1);
  assert.equal(progress[1].errors, 2);
  assert.equal(progress[1].currentPath, 'game10.nes');
  assert.equal(progress[1].total, 11);
  const receipt = job.receipt;
  receipt.processed = 0;
  assert.equal(job.receipt.processed, 11);
});

test('an empty identification job does not publish progress', () => {
  const job = new IdentificationJob(0, () => assert.fail('Unexpected progress'));
  assert.equal(job.receipt.processed, 0);
  assert.deepEqual(job.results, []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CollectionJob } from '../../src/renderer/app/collection-job';

test('cancellation targets only the running job and is sent once when accepted', async () => {
  const job = new CollectionJob();
  let calls = 0;
  const result = await job.execute(
    'scan',
    async () => {
      calls++;
      return true;
    },
    async () => {
      assert.equal(job.matches('scan'), true);
      assert.equal(job.matches('old'), false);
      assert.equal(await job.cancel(), true);
      assert.equal(await job.cancel(), false);
      return 42;
    }
  );
  assert.equal(result, 42);
  assert.equal(calls, 1);
  assert.equal(job.matches('scan'), false);
  assert.equal(await job.cancel(), false);
});

test('a rejected cancellation can be retried and a failed job releases its slot', async () => {
  const job = new CollectionJob();
  let calls = 0;
  await assert.rejects(
    job.execute(
      'first',
      async () => ++calls > 1,
      async () => {
        assert.equal(await job.cancel(), false);
        assert.equal(await job.cancel(), true);
        throw new Error('failed');
      }
    ),
    /failed/
  );
  assert.equal(job.matches('first'), false);
  assert.equal(
    await job.execute(
      'second',
      async () => true,
      async () => 7
    ),
    7
  );
});

test('overlapping jobs cannot replace the active cancellation target', async () => {
  const job = new CollectionJob();
  await job.execute(
    'first',
    async () => true,
    async () => {
      await assert.rejects(
        job.execute(
          'second',
          async () => false,
          async () => 0
        ),
        /already running/
      );
      assert.equal(job.matches('first'), true);
      assert.equal(await job.cancel(), true);
    }
  );
});

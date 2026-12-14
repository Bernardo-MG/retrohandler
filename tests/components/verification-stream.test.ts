import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { verificationStream } from '../../src/main/components/streams/verification-stream';

test('verification streams forward unchanged bytes and verify completion once', async () => {
  const chunks = [Buffer.from('abc'), Buffer.from('def')];
  const accepted: Buffer[] = [];
  let completions = 0;
  const stream = verificationStream(
    (chunk) => accepted.push(chunk),
    () => completions++
  );
  assert.deepEqual(await buffer(Readable.from(chunks).pipe(stream)), Buffer.concat(chunks));
  assert.deepEqual(accepted, chunks);
  assert.equal(completions, 1);
});

test('verification streams propagate chunk and completion failures', async () => {
  const invalid = verificationStream(() => {
    throw 'Invalid chunk';
  });
  await assert.rejects(buffer(Readable.from([Buffer.from('abc')]).pipe(invalid)), /Invalid chunk/);
  const incomplete = verificationStream(
    () => {},
    () => {
      throw 'Incomplete stream';
    }
  );
  await assert.rejects(buffer(Readable.from([Buffer.from('abc')]).pipe(incomplete)), /Incomplete stream/);
});

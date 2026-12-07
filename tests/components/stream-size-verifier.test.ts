import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { StreamSizeVerifier } from '../../src/main/components/streams/stream-size-verifier';

const errors = {
  invalidSize: 'Invalid size',
  invalidChunk: 'Invalid chunk',
  oversized: 'Too many bytes',
  truncated: 'Too few bytes'
};

test('stream size verifier accepts exact byte counts across multiple chunks', () => {
  const size = new StreamSizeVerifier(3, errors);
  const first = Buffer.from('a');
  assert.equal(size.accept(first), first);
  assert.equal(size.size, 1);
  size.accept(new Uint8Array([2, 3]));
  assert.equal(size.size, 3);
  size.assertComplete();
  new StreamSizeVerifier(0, errors).assertComplete();
});

test('stream size verifier rejects malformed, excessive and incomplete input', () => {
  for (const invalid of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => new StreamSizeVerifier(invalid, errors), /Invalid size/);
  }
  const size = new StreamSizeVerifier(2, errors);
  assert.throws(() => size.accept('a'), /Invalid chunk/);
  size.accept(Buffer.from('a'));
  assert.throws(() => size.accept(Buffer.from('bc')), /Too many bytes/);
  assert.equal(size.size, 1);
  assert.throws(() => size.assertComplete(), /Too few bytes/);
  size.accept(Buffer.from('b'));
  size.assertComplete();
});

test('size verification streams forward validated bytes and complete in order', async () => {
  const size = new StreamSizeVerifier(3, errors);
  const progress: number[] = [];
  let completed = false;
  const stream = size.createStream(
    () => progress.push(size.size),
    () => {
      assert.equal(size.size, 3);
      completed = true;
    }
  );
  assert.deepEqual(
    await buffer(Readable.from([Buffer.from('a'), Buffer.from('bc')]).pipe(stream)),
    Buffer.from('abc')
  );
  assert.deepEqual(progress, [1, 3]);
  assert.equal(completed, true);
});

test('size verification streams reject excess or incomplete data before callbacks', async () => {
  for (const [input, message] of [
    ['abc', /Too many bytes/],
    ['a', /Too few bytes/]
  ] as const) {
    const size = new StreamSizeVerifier(2, errors);
    let accepted = 0;
    const stream = size.createStream(
      () => accepted++,
      () => assert.fail('Unexpected completion')
    );
    await assert.rejects(buffer(Readable.from([Buffer.from(input)]).pipe(stream)), message);
    assert.equal(accepted, input.length > 2 ? 0 : 1);
  }
});

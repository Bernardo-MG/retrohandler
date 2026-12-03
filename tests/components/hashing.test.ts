import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sha256, sha256OrNull } from '../../src/main/utils/hashing';

test('nullable SHA-256 distinguishes missing content from an empty file', () => {
  assert.equal(sha256OrNull(null), null);
  assert.equal(
    sha256OrNull(Buffer.alloc(0)),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  const content = Buffer.from('abc');
  assert.equal(sha256OrNull(content), sha256(content));
  assert.equal(sha256(content), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

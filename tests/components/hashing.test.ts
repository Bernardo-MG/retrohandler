import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sha256 } from '../../src/main/components/hashing/sha256';

test('SHA-256 hashes empty and non-empty content', () => {
  assert.equal(sha256(Buffer.alloc(0)), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(
    sha256(Buffer.from('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

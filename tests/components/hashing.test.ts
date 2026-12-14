import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { sha256 } from '../../src/main/components/hashing/sha256';
import { romId } from '../../src/main/rom/rom-identity';

test('SHA-256 hashes empty and non-empty content', () => {
  assert.equal(sha256(Buffer.alloc(0)), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(
    sha256(Buffer.from('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('ROM identity uses source scope, UTF-8 encoding and tuple boundaries', () => {
  const romSource = 'Café';
  const folder = 'ゲーム';
  const filename = 'game.nes';
  const expected = createHash('sha256')
    .update(JSON.stringify([romSource, folder, filename]))
    .digest('hex');
  assert.equal(romId(romSource, folder, filename), expected);
  assert.notEqual(romId(romSource, folder, filename), romId('other', folder, filename));
  assert.notEqual(romId('ab', 'c', filename), romId('a', 'bc', filename));
});

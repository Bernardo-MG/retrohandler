import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../../src/domain/model/game';
import { Fingerprint } from '../../src/domain/model/fingerprint';

test('game group titles are normalized and must not be empty', () => {
  const game = new Game(1, '  Example  ');
  assert.equal(game.title, 'Example');
  assert.throws(() => game.rename('  '), /Game title must not be empty/);
  assert.equal(game.title, 'Example');
  game.rename('New');
  assert.equal(game.title, 'New');
});

test('fingerprints normalize and validate digests', () => {
  assert.equal(new Fingerprint('crc32', 'ABCDEF12').hash, 'abcdef12');
  assert.throws(() => new Fingerprint('sha1', 'abcd'));
});

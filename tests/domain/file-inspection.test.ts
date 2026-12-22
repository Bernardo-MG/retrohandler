import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateInspection, type FileInspection } from '../../src/domain/model/rom-file';
import { Game } from '../../src/domain/model/game';

const inspection: FileInspection = {
  bytes: 4,
  modifiedAt: 1,
  status: 'inspected',
  contents: [{ entryPath: null, bytes: 4, fingerprints: [{ algorithm: 'crc32', hash: 'ABCDEF12' }] }]
};

test('inspection normalizes fingerprints and rejects inconsistent raw content', () => {
  assert.equal(validateInspection(inspection).contents[0].fingerprints[0].hash, 'abcdef12');
  assert.throws(() => validateInspection({ ...inspection, bytes: 5 }), /Invalid or duplicate/);
  assert.throws(
    () => validateInspection({ ...inspection, contents: [...inspection.contents, ...inspection.contents] }),
    /Invalid or duplicate/
  );
});

test('successful inspection requires content and failed inspection cannot retain content', () => {
  assert.throws(() => validateInspection({ ...inspection, contents: [] }), /Invalid physical/);
  assert.throws(() => validateInspection({ ...inspection, status: 'error' }), /Invalid physical/);
});

test('game group titles are normalized and must not be empty', () => {
  const game = new Game(1, '  Example  ');
  assert.equal(game.title, 'Example');
  assert.throws(() => game.rename('  '), /Game title must not be empty/);
  assert.equal(game.title, 'Example');
  game.rename('New');
  assert.equal(game.title, 'New');
});

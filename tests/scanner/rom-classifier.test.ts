import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { RomClassifier } from '../../src/main/scanner/rom-classifier';
import type { SystemDefinition } from '../../src/shared';

const system: SystemDefinition = {
  id: 'custom',
  name: 'Custom system',
  manufacturer: null,
  extensions: ['.bin', '.custom']
};
const classifier = new RomClassifier();

test('classifier excludes referenced BIN tracks without excluding other eligible files', () => {
  const tracks = new Set(['track.bin', 'game.custom', 'game.zip']);
  assert.equal(classifier.accepts(path.join('disc', 'Track.BIN'), tracks, system), false);
  assert.equal(classifier.accepts(path.join('disc', 'Standalone.BIN'), tracks, system), true);
  assert.equal(classifier.accepts('Game.CUSTOM', tracks, system), true);
  assert.equal(classifier.accepts('Game.ZIP', tracks, system), true);
  assert.equal(classifier.accepts('Game.txt', tracks, system), false);
  assert.equal(classifier.accepts('Track.BIN', new Set(), system), true);
});

test('classifier accepts only selected system extensions and archives', () => {
  const other: SystemDefinition = { ...system, id: 'other', extensions: ['.other'] };
  assert.equal(classifier.accepts('Game.custom', new Set(), other), false);
  assert.equal(classifier.accepts('Game.bin', new Set(), other), false);
  assert.equal(classifier.accepts('Game.other', new Set(), other), true);
  assert.equal(classifier.accepts('Game.7Z', new Set(), other), true);
});

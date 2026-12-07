import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { RomClassifier } from '../../src/main/scanner/rom-classifier';
import { SystemCatalogue } from '../../src/main/systems';

const catalogue = new SystemCatalogue({
  systems: [{ id: 'custom', name: 'Custom system', manufacturer: null, extensions: ['.bin', '.custom'] }]
});

test('classifier excludes referenced BIN tracks without excluding other eligible files', () => {
  const classifier = new RomClassifier(catalogue);
  const tracks = new Set(['track.bin', 'game.custom', 'game.zip']);
  assert.equal(classifier.accepts(path.join('disc', 'Track.BIN'), tracks), false);
  assert.equal(classifier.accepts(path.join('disc', 'Standalone.BIN'), tracks), true);
  assert.equal(classifier.accepts('Game.CUSTOM', tracks), true);
  assert.equal(classifier.accepts('Game.ZIP', tracks), true);
  assert.equal(classifier.accepts('Game.txt', tracks), false);
  assert.equal(classifier.accepts('Track.BIN', new Set()), true);
});

test('classifier uses the supplied system catalogue for ROM eligibility', () => {
  const classifier = new RomClassifier(new SystemCatalogue({ systems: [] }));
  assert.equal(classifier.accepts('Game.custom', new Set()), false);
  assert.equal(classifier.accepts('Game.bin', new Set()), false);
  assert.equal(classifier.accepts('Game.7Z', new Set()), true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatCatalogue, normalizeDat } from '../../src/domain/model/dat-catalogue';
import { DatEntry } from '../../src/domain/model/dat-entry';
import { DatGame } from '../../src/domain/model/dat-game';

test('DAT entries normalize fingerprints and reject invalid names and digests', () => {
  const entry = new DatEntry(1, 'game.rom', [{ algorithm: 'crc32', hash: 'ABCDEF12' }]);
  assert.equal(entry.fingerprints[0].hash, 'abcdef12');
  assert.ok(Object.isFrozen(entry.fingerprints));
  assert.throws(() => new DatEntry(1, '', []), /DAT entry/);
  assert.throws(() => new DatEntry(1, 'game.rom', [{ algorithm: 'crc32', hash: 'bad' }]));
});

test('DAT games reject duplicate entries and catalogues reject invalid names', () => {
  const entry = new DatEntry(1, 'game.rom', []);
  assert.throws(() => new DatGame(1, 1, 'Game', null, [entry, entry]), /duplicate/);
  assert.throws(() => new DatCatalogue(1, ' '), /catalogue name/);
  assert.equal(new DatCatalogue(1, ' Catalogue ').name, 'Catalogue');
});

test('DAT imports reject circular parent relationships', () => {
  assert.throws(() => normalizeDat({ name: 'Catalogue', games: [{ name: 'Game', parent: 'Game', entries: [{ filename: 'game.rom', fingerprints: [{ algorithm: 'crc32', hash: 'abcdef12' }] }] }] }), /Circular/);
});

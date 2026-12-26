import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatCatalogue } from '../../src/domain/model/dat-catalogue';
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
  assert.throws(() => new DatCatalogue(1, ' ', 'nes'), /catalogue name/);
  assert.equal(new DatCatalogue(1, ' Catalogue ', 'nes').name, 'Catalogue');
});

test('DAT imports reject circular parent relationships', () => {
  assert.throws(
    () =>
      DatCatalogue.normalize({
        name: 'Catalogue',
        games: [
          {
            name: 'Game',
            parent: 'Game',
            entries: [{ filename: 'game.rom', fingerprints: [{ algorithm: 'crc32', hash: 'abcdef12' }] }]
          }
        ]
      }),
    /Circular/
  );
});

test('DAT definitions preserve parent names and normalize fingerprints', () => {
  const result = DatCatalogue.normalize({
    name: ' Catalogue ',
    games: [
      { name: 'Parent', parent: null, entries: [] },
      {
        name: 'Child',
        parent: 'Parent',
        entries: [{ filename: 'game.rom', fingerprints: [{ algorithm: 'crc32', hash: 'ABCDEF12' }] }]
      }
    ]
  });
  assert.equal(result.name, 'Catalogue');
  assert.equal(result.games[1].parent, 'Parent');
  assert.equal(result.games[1].entries[0].fingerprints[0].hash, 'abcdef12');
});

test('persisted DAT games cannot be their own parent', () => {
  assert.throws(() => new DatGame(1, 2, 'Game', 1, []), /Circular DAT parent/);
  assert.equal(new DatGame(1, 2, 'Game', 3, []).parentId, 3);
  assert.equal(new DatGame(null, null, 'Game', null, []).parentId, null);
});

test('DAT imports reject duplicate games and invalid game names', () => {
  const game = { name: 'Game', parent: null, entries: [] };
  assert.throws(
    () => DatCatalogue.normalize({ name: 'Catalogue', games: [game, game] }),
    /duplicate DAT game/
  );
  assert.throws(
    () => DatCatalogue.normalize({ name: 'Catalogue', games: [{ ...game, name: ' ' }] }),
    /DAT game/
  );
});

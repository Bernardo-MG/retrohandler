import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomArtwork } from '../../src/domain/model/rom-artwork';
import { RomMetadata } from '../../src/domain/model/rom-metadata';

test('artwork requires a supported type and a canonical content address', () => {
  const filename = `${'a'.repeat(64)}.png`;
  assert.deepEqual({ ...new RomArtwork('logo', filename) }, { type: 'logo', filename });
  assert.throws(() => new RomArtwork('logo', '../unsafe.png'), /Invalid artwork filename/);
  assert.throws(() => new RomArtwork('invalid' as 'logo', filename), /Unsupported artwork type/);
});

test('reference selections preserve distinct known codes and reject unknown codes', () => {
  const catalogues = { genres: [{ code: 'action', name: 'Action' }], regions: [], languages: [] };
  const data = {
    description: null,
    releaseDate: null,
    maxPlayers: null,
    regions: [],
    languages: [],
    developers: [],
    publishers: []
  };
  assert.deepEqual(new RomMetadata({ ...data, genres: ['action', 'action'] }, catalogues).toData().genres, [
    'action'
  ]);
  assert.throws(() => new RomMetadata({ ...data, genres: ['unknown'] }, catalogues), /Unknown genres code/);
});

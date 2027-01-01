import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rom } from '../../src/domain/model/rom';
import { RomEntryPoint } from '../../src/domain/model/rom-entry-point';
import { RomMetadata } from '../../src/domain/model/rom-metadata';

test('domain snapshots survive structured cloning and validated reconstruction', () => {
  const rom = new Rom({
    id: 'rom',
    gameId: 1,
    systemId: 'nes',
    title: ' Game ',
    version: null,
    path: '/roms'
  });
  const file = new RomEntryPoint({
    id: 2,
    romId: 'rom',
    relativePath: 'game.nes',
    label: null
  });
  const catalogues = { genres: [], regions: [], languages: [] };
  const metadata = new RomMetadata(
    {
      description: null,
      releaseDate: '2000-02',
      maxPlayers: 2,
      genres: [],
      regions: [],
      languages: [],
      developers: ['Studio'],
      publishers: []
    },
    catalogues
  );
  const snapshot = structuredClone({
    rom: rom.toData(),
    file: file.toData(),
    metadata: metadata.toData()
  });
  assert.deepEqual(new Rom(snapshot.rom).toData(), rom.toData());
  assert.deepEqual(new RomEntryPoint(snapshot.file).toData(), file.toData());
  assert.deepEqual(new RomMetadata(snapshot.metadata, catalogues).toData(), metadata.toData());
  assert.equal(snapshot.file.romId, snapshot.rom.id);
  snapshot.rom.title = 'Changed';
  assert.equal(rom.toData().title, 'Game');
});

test('ROM identity and registered launch path reject invalid intrinsic values', () => {
  const rom = {
    id: 'rom',
    gameId: null,
    systemId: 'nes',
    title: 'Game',
    version: null,
    path: '/roms'
  };
  assert.throws(() => new Rom({ ...rom, id: '' }), /Invalid ROM identity/);
  assert.throws(() => new Rom({ ...rom, gameId: 0 }), /Invalid ROM identity/);
  assert.throws(() => new Rom({ ...rom, path: '' }), /Invalid ROM identity/);
  const file = new RomEntryPoint({
    id: 1,
    romId: 'rom',
    relativePath: 'game.nes',
    label: null
  });
  assert.throws(
    () => new RomEntryPoint({ ...file.toData(), relativePath: '../game.nes' }),
    /Invalid ROM relative path/
  );
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rom } from '../../src/domain/model/rom';
import { RomFile } from '../../src/domain/model/rom-file';
import { RomMetadata } from '../../src/domain/model/rom-metadata';

test('domain snapshots survive structured cloning and validated reconstruction', () => {
  const rom = new Rom({
    id: 'rom',
    gameId: 1,
    systemId: 'nes',
    title: ' Game ',
    version: null,
    path: '/roms',
    entryName: 'game.nes'
  });
  const file = new RomFile({
    id: 2,
    romId: 'rom',
    relativePath: '.',
    filename: 'game.nes',
    bytes: 4,
    modifiedAt: 1,
    inspectionStatus: 'inspected'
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
  assert.deepEqual(new RomFile(snapshot.file).toData(), file.toData());
  assert.deepEqual(new RomMetadata(snapshot.metadata, catalogues).toData(), metadata.toData());
  assert.equal(snapshot.file.romId, snapshot.rom.id);
  snapshot.rom.title = 'Changed';
  assert.equal(rom.toData().title, 'Game');
});

test('ROM identity and registered file location reject invalid intrinsic values', () => {
  const rom = {
    id: 'rom',
    gameId: null,
    systemId: 'nes',
    title: 'Game',
    version: null,
    path: '/roms',
    entryName: 'game.nes'
  };
  assert.throws(() => new Rom({ ...rom, id: '' }), /Invalid ROM identity/);
  assert.throws(() => new Rom({ ...rom, gameId: 0 }), /Invalid ROM identity/);
  assert.throws(() => new Rom({ ...rom, entryName: '../game.nes' }), /Invalid ROM identity/);
  const file = new RomFile({
    id: 1,
    romId: 'rom',
    relativePath: '.',
    filename: 'game.nes',
    bytes: 4,
    modifiedAt: 1,
    inspectionStatus: 'inspected'
  });
  assert.throws(() => new RomFile({ ...file.toData(), filename: '../game.nes' }), /Invalid registered physical file/);
});

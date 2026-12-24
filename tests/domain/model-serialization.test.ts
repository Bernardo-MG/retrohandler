import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rom } from '../../src/domain/model/rom';
import { RomFile } from '../../src/domain/model/rom-file';
import { RomContent } from '../../src/domain/model/rom-content';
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
  const content = new RomContent({
    id: 3,
    fileId: 2,
    entryPath: null,
    bytes: 4,
    fingerprints: [{ algorithm: 'crc32', hash: 'ABCDEF12' }]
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
    content: content.toData(),
    metadata: metadata.toData()
  });
  assert.deepEqual(new Rom(snapshot.rom).toData(), rom.toData());
  assert.deepEqual(new RomFile(snapshot.file).toData(), file.toData());
  assert.deepEqual(new RomContent(snapshot.content).toData(), content.toData());
  assert.deepEqual(new RomMetadata(snapshot.metadata, catalogues).toData(), metadata.toData());
  assert.equal(snapshot.file.romId, snapshot.rom.id);
  assert.equal(snapshot.content.fileId, snapshot.file.id);
  assert.equal(snapshot.content.fingerprints[0].hash, 'abcdef12');
  snapshot.rom.title = 'Changed';
  snapshot.content.fingerprints[0].hash = '00000000';
  assert.equal(rom.toData().title, 'Game');
  assert.equal(content.toData().fingerprints[0].hash, 'abcdef12');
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
  const before = file.toData();
  assert.throws(() => file.relocate('.', '../game.nes', 4, 1, true), /Invalid registered physical file/);
  assert.deepEqual(file.toData(), before);
});

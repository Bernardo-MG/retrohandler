import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../../src/domain/model/game';
import { Company } from '../../src/domain/model/company';
import { DatCatalogue } from '../../src/domain/model/dat-catalogue';
import { DatGame } from '../../src/domain/model/dat-game';
import { DatEntry } from '../../src/domain/model/dat-entry';
import { RomContent } from '../../src/domain/model/rom-content';
import { Rom } from '../../src/domain/model/rom';
import { RomFile } from '../../src/domain/model/rom-file';
import { isRomId } from '../../src/domain/model/rom-identity';
import { isSystemId } from '../../src/domain/model/system-identity';

test('ROM identity is consistent across releases and registered files', () => {
  const rom = {
    id: 'rom',
    gameId: null,
    systemId: 'nes',
    title: 'Game',
    version: null,
    path: '/roms',
    entryName: 'game.nes'
  };
  const file = {
    id: 1,
    romId: 'rom',
    relativePath: '.',
    filename: 'game.nes',
    bytes: 4,
    modifiedAt: null,
    inspectionStatus: 'pending' as const
  };
  for (const id of ['', 'a'.repeat(129), 'a\0b']) {
    assert.equal(isRomId(id), false);
    assert.throws(() => new Rom({ ...rom, id }));
    assert.throws(() => new RomFile({ ...file, romId: id }));
  }
  for (const id of ['rom', 'a'.repeat(128)]) {
    assert.equal(isRomId(id), true);
    assert.equal(new Rom({ ...rom, id }).toData().id, id);
    assert.equal(new RomFile({ ...file, romId: id }).toData().romId, id);
  }
});

test('ROM system identity follows the catalogue identifier rules', () => {
  const rom = {
    id: 'rom',
    gameId: null,
    systemId: 'nes',
    title: 'Game',
    version: null,
    path: '/roms',
    entryName: 'game.nes'
  };
  for (const systemId of ['', 'NES', 'a/b', 'constructor', 'prototype', 'a'.repeat(65)]) {
    assert.equal(isSystemId(systemId), false);
    assert.throws(() => new Rom({ ...rom, systemId }));
  }
  for (const systemId of ['nes', 'mega-drive', 'a'.repeat(64)]) {
    assert.equal(isSystemId(systemId), true);
    assert.equal(new Rom({ ...rom, systemId }).toData().systemId, systemId);
  }
});

test('numeric entity identities allow null before persistence and reject invalid numbers', () => {
  const constructors = [
    (id: number | null) => new Game(id, 'Game'),
    (id: number | null) => new Company(id, 'Company'),
    (id: number | null) => new DatCatalogue(id, 'Catalogue', 'nes'),
    (id: number | null) => new DatEntry(id, 'game.rom', []),
    (id: number | null) => new DatGame(id, null, 'Game', null, [])
  ];
  for (const create of constructors) {
    for (const id of [null, 1, Number.MAX_SAFE_INTEGER]) {
      assert.equal(create(id).id, id);
    }
    for (const id of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => create(id), /identity/);
    }
  }
});

test('numeric owner and parent identities must be positive safe integers', () => {
  const content = { id: 1, fileId: 2, entryPath: null, bytes: 4, fingerprints: [] };
  for (const id of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => new DatGame(1, id, 'Game', null, []), /identity/);
    assert.throws(() => new DatGame(1, 2, 'Game', id, []), /identity/);
    assert.throws(() => new RomContent({ ...content, id }), /identity/);
    assert.throws(() => new RomContent({ ...content, fileId: id }), /identity/);
  }
  assert.equal(new DatGame(1, 2, 'Game', 3, []).parentId, 3);
  assert.deepEqual(new RomContent(content).toData(), content);
});

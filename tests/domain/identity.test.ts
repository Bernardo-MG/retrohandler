import assert from 'node:assert/strict';
import { test } from 'node:test';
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

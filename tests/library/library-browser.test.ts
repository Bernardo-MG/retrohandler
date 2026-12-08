import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/database/sql/types';
import { DatabaseConnection } from '../../src/main/database/database-connection';
import { createRomSourceRepository } from '../../src/main/database/repositories/rom-sources';
import { createRomRepository } from '../../src/main/database/repositories/roms';
import { createMetadataRepository } from '../../src/main/database/repositories/metadata';
import { createIdentificationRepository } from '../../src/main/database/repositories/identification';

function openLibrary(file: string) {
  const database = DatabaseConnection.open(file, adapter);
  return {
    database,
    romSources: createRomSourceRepository(database),
    roms: createRomRepository(database),
    identification: createIdentificationRepository(database),
    metadata: createMetadataRepository(database)
  };
}
type TestRepositories = ReturnType<typeof openLibrary>;
import type { LibraryQuery, ScanResult } from '../../src/shared';

function adapter(filename: string): DatabaseHandle {
  const db = new DatabaseSync(filename);
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const value = fn();
        db.exec('COMMIT');
        return value;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    close: () => db.close()
  };
}
function scan(source: string, systemId: string, items: Array<[string, number]>): ScanResult {
  return {
    source,
    systemId,
    scannedAt: new Date().toISOString(),
    ignored: 0,
    warnings: [],
    games: items.map(([name, bytes]) => ({
      id: `${source}-${name}`,
      name,
      systemId,
      folder: source,
      filename: `${name}.rom`,
      bytes
    }))
  };
}
function query(overrides: Partial<LibraryQuery> = {}): LibraryQuery {
  return {
    search: '',
    systemId: null,
    sort: 'name',
    descending: false,
    offset: 0,
    limit: 2,
    ...overrides
  };
}
function withStore(callback: (store: TestRepositories, file: string) => void) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-browser-'));
  const file = path.join(root, 'library.sqlite');
  try {
    const store = openLibrary(file);
    try {
      callback(store, file);
    } finally {
      store.database.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('initial schema persists existing games when reopened', () =>
  withStore((store, file) => {
    store.romSources.saveScan(scan('C:/roms', 'nes', [['Zelda', 3]]));
    assert.equal(store.romSources.listRomSources()[0].rootPath, 'C:/roms');
    assert.equal(store.roms.queryLibrary(query()).total, 1);
    // Opening an existing version-1 database is safe too.
    const reopened = openLibrary(file);
    assert.equal(reopened.romSources.listRomSources().length, 1);
    reopened.database.close();
  }));

test('pagination across romSources is stable and sorting works', () =>
  withStore((store) => {
    store.romSources.saveScan(
      scan('A:/roms', 'nes', [
        ['Zelda', 12],
        ['Mario', 8]
      ])
    );
    store.romSources.saveScan(scan('B:/roms', 'megadrive', [['Sonic', 11]]));
    store.romSources.saveScan(scan('C:/roms', 'nes', [['Mario', 13]]));
    assert.deepEqual(
      store.roms.queryLibrary(query()).items.map((r) => r.name),
      ['Mario', 'Mario']
    );
    assert.deepEqual(
      store.roms.queryLibrary(query({ offset: 2 })).items.map((r) => r.name),
      ['Sonic', 'Zelda']
    );
    assert.deepEqual(
      store.roms.queryLibrary(query({ sort: 'bytes', descending: true })).items.map((r) => r.bytes),
      [13, 12]
    );
    assert.equal(store.roms.queryLibrary(query({ systemId: 'nes' })).total, 3);
    assert.equal(store.roms.listSystems().find((x) => x.systemId === 'nes')?.count, 3);
    assert.deepEqual(
      store.roms.queryLibrary(query({ systemId: 'nes', offset: 2 })).items.map((entry) => entry.name),
      ['Zelda']
    );
    assert.equal(
      store.roms.queryLibrary(query({ systemId: 'nes', search: 'Mario', identification: 'pending' })).total,
      2
    );
    assert.deepEqual(
      store.identification.entriesForIdentification('nes').map((entry) => entry.source),
      ['A:/roms', 'A:/roms', 'C:/roms']
    );
  }));

test('search escapes SQL LIKE wildcards and supports platform filtering', () =>
  withStore((store) => {
    store.romSources.saveScan(
      scan('A:/roms', 'nes', [
        ['Game_1', 1],
        ['Game-1', 1]
      ])
    );
    store.romSources.saveScan(scan('B:/roms', 'snes', [['Game%2', 1]]));
    assert.equal(store.roms.queryLibrary(query({ search: '_' })).total, 1);
    assert.equal(store.roms.queryLibrary(query({ search: '%' })).total, 1);
    assert.equal(store.roms.queryLibrary(query({ systemId: 'nes' })).total, 2);
    assert.throws(() => store.roms.queryLibrary(query({ limit: 999 })), /Invalid library page/);
  }));

test('removing one directory preserves the other directories and physical ROMs', () =>
  withStore((store, file) => {
    const first = path.join(path.dirname(file), 'first');
    const second = path.join(path.dirname(file), 'second');
    mkdirSync(first);
    const rom = path.join(first, 'Mario.rom');
    writeFileSync(rom, 'rom');
    store.romSources.saveScan(scan(first, 'nes', [['Mario', 3]]));
    store.romSources.saveScan(scan(second, 'nes', [['Zelda', 2]]));
    store.romSources.saveScan(scan('C:/roms', 'snes', [['F-Zero', 1]]));
    store.romSources.removeRomSource(first);
    assert.equal(readFileSync(rom, 'utf8'), 'rom');
    assert.deepEqual(
      store.roms.queryLibrary(query({ systemId: 'nes' })).items.map((entry) => entry.name),
      ['Zelda']
    );
    assert.equal(store.roms.queryLibrary(query({ systemId: 'snes' })).total, 1);
    assert.equal(store.romSources.listRomSources().length, 2);
  }));

test('multiple ROM directories belong to a system, including empty directories', () =>
  withStore((store, file) => {
    store.romSources.saveScan(scan('A:/nes', 'nes', [['Mario', 1]]));
    store.romSources.saveScan(scan('B:/nes', 'nes', []));
    store.romSources.saveScan(scan('C:/snes', 'snes', [['F-Zero', 2]]));
    store.romSources.saveScan(scan('D:/gba', 'gba', []));
    assert.deepEqual(
      store.roms.listSystems().map((row) => ({ ...row })),
      [
        { systemId: 'gba', count: 0 },
        { systemId: 'nes', count: 1 },
        { systemId: 'snes', count: 1 }
      ]
    );
    const reopened = openLibrary(file);
    try {
      assert.deepEqual(
        reopened.romSources.listRomSources().map(({ rootPath, systemId, gameCount }) => ({
          rootPath,
          systemId,
          gameCount
        })),
        [
          { rootPath: 'D:/gba', systemId: 'gba', gameCount: 0 },
          { rootPath: 'A:/nes', systemId: 'nes', gameCount: 1 },
          { rootPath: 'B:/nes', systemId: 'nes', gameCount: 0 },
          { rootPath: 'C:/snes', systemId: 'snes', gameCount: 1 }
        ]
      );
    } finally {
      reopened.database.close();
    }
  }));

test('a ROM directory cannot be registered to another system without removing it first', () =>
  withStore((store) => {
    const root = 'A:/roms';
    store.romSources.saveScan(scan(root, 'nes', [['Mario', 1]]));
    assert.throws(
      () => store.romSources.saveScan(scan(root, 'snes', [['F-Zero', 2]])),
      /already registered for another system/
    );
    assert.equal(store.romSources.listRomSources()[0].systemId, 'nes');
    assert.deepEqual(
      store.roms.queryLibrary(query()).items.map((rom) => rom.name),
      ['Mario']
    );
    store.romSources.removeRomSource(root);
    store.romSources.saveScan(scan(root, 'snes', [['F-Zero', 2]]));
    assert.equal(store.romSources.listRomSources()[0].systemId, 'snes');
    assert.deepEqual(
      store.roms.queryLibrary(query()).items.map((rom) => rom.systemId),
      ['snes']
    );
  }));

test('browsing and filtered system assignment reject invalid filters before querying ROMs', () =>
  withStore((store) => {
    store.romSources.saveScan(scan('A:/roms', 'nes', [['Mario', 1]]));
    const filter = { systemId: 'nes', search: '', identification: 'pending' as const };
    for (const invalid of [
      { ...filter, identification: '' as LibraryQuery['identification'] },
      { ...filter, systemId: '../nes' },
      { ...filter, search: 'x'.repeat(257) }
    ]) {
      assert.throws(() => store.roms.queryLibrary(query(invalid)), /Invalid library filter/);
      assert.throws(
        () => store.metadata.bulkAssignSystem({ scope: 'filtered', filter: invalid }, 'snes'),
        /Invalid bulk filter/
      );
    }
    assert.equal(store.roms.queryLibrary(query(filter)).total, 1);
    assert.equal(store.metadata.bulkAssignSystem({ scope: 'filtered', filter }, 'snes'), 1);
    assert.equal(store.roms.queryLibrary(query({ systemId: 'snes' })).total, 1);
  }));

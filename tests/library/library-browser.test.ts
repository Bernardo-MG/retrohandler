import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/database/sql/types';
import { openTestRepositories, type TestRepositories } from '../helpers/database';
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
    source: null,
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
    const store = openTestRepositories(file, adapter);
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
    assert.equal(store.romSources.listRomSources()[0].label, 'roms');
    assert.equal(store.roms.queryLibrary(query()).total, 1);
    // Opening an existing version-1 database is safe too.
    const reopened = openTestRepositories(file, adapter);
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
    store.romSources.saveScan(
      scan('B:/roms', 'megadrive', [['Sonic', 11]])
    );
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
    assert.equal(store.roms.queryLibrary(query({ source: 'A:/roms' })).total, 2);
    assert.equal(store.roms.listSystems(null).find((x) => x.systemId === 'nes')?.count, 3);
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

test('rename survives rescans; remove forgets only selected source', () =>
  withStore((store) => {
    store.romSources.saveScan(scan('A:/roms', 'nes', [['Mario', 1]]));
    store.romSources.saveScan(scan('B:/roms', 'megadrive', [['Sonic', 1]]));
    store.romSources.renameRomSource('A:/roms', 'My Classics');
    store.romSources.saveScan(scan('A:/roms', 'nes', [['Zelda', 2]]));
    assert.equal(
      store.romSources.listRomSources().find((c) => c.rootPath === 'A:/roms')?.label,
      'My Classics'
    );
    store.romSources.removeRomSource('A:/roms');
    assert.equal(store.roms.queryLibrary(query()).total, 1);
    assert.equal(store.romSources.listRomSources()[0].rootPath, 'B:/roms');
    assert.throws(() => store.romSources.renameRomSource('missing', 'Name'), /not found/);
  }));


test('multiple ROM directories belong to a system, including empty directories', () =>
  withStore((store, file) => {
    store.romSources.saveScan(scan('A:/nes', 'nes', [['Mario', 1]]));
    store.romSources.saveScan(scan('B:/nes', 'nes', []));
    store.romSources.saveScan(scan('C:/snes', 'snes', [['F-Zero', 2]]));
    const reopened = openTestRepositories(file, adapter);
    try {
      assert.deepEqual(
        reopened.romSources.listRomSources().map(({ rootPath, systemId, gameCount }) => ({
          rootPath, systemId, gameCount
        })),
        [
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
    assert.deepEqual(store.roms.queryLibrary(query()).items.map((rom) => rom.name), ['Mario']);
    store.romSources.removeRomSource(root);
    store.romSources.saveScan(scan(root, 'snes', [['F-Zero', 2]]));
    assert.equal(store.romSources.listRomSources()[0].systemId, 'snes');
    assert.deepEqual(store.roms.queryLibrary(query()).items.map((rom) => rom.systemId), ['snes']);
  }));

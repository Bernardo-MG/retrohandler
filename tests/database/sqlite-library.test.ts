import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';
import { openTestRepositories } from '../helpers/database';
import type { LibraryQuery, ScanResult } from '../../src/shared';

// Node 22+ includes a SQLite implementation that can exercise the real SQL,
// without requiring the Electron-specific better-sqlite3 native binary.
let DatabaseSync:
  | (new (
      file: string,
      options?: { readOnly: boolean }
    ) => {
      exec(query: string): void;
      prepare(query: string): unknown;
      close(): void;
    })
  | undefined;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  /* Older Node: skip SQLite integration tests. */
}

function testDatabase(file: string, readOnly = false): DatabaseHandle {
  if (!DatabaseSync) throw new Error('node:sqlite is unavailable');
  const db = new DatabaseSync(file, { readOnly });
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close()
  };
}

function result(source: string, names: string[], warnings: ScanResult['warnings'] = []): ScanResult {
  return {
    source,
    systemId: 'nes',
    scannedAt: new Date().toISOString(),
    ignored: 0,
    warnings,
    games: names.map((name) => ({
      id: name,
      name,
      systemId: 'nes',
      folder: source,
      filename: `${name}.nes`,
      bytes: 123
    }))
  };
}

const query = (): LibraryQuery => ({
  systemId: 'nes',
  search: '',
  sort: 'name',
  descending: false,
  offset: 0,
  limit: 20
});

test(
  'SQLite saves and restores ROMs and their source across database reopen',
  { skip: !DatabaseSync },
  async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-db-'));
    const file = path.join(root, 'app', 'retrohandler.sqlite');
    try {
      const first = openTestRepositories(file, testDatabase);
      first.romSources.saveScan(result('C:\\roms', ['Game A', 'Game B']));
      first.database.close();
      const second = openTestRepositories(file, testDatabase);
      const restored = second.roms.queryLibrary(query());
      assert.deepEqual(
        restored.items.map((game) => game.name),
        ['Game A', 'Game B']
      );
      assert.equal(restored.total, 2);
      assert.equal(second.romSources.listRomSources()[0].rootPath, 'C:\\roms');
      second.database.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
);

test(
  'SQLite rescan updates and removes entries, preserving unseen files after warnings',
  { skip: !DatabaseSync },
  async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-db-'));
    try {
      const store = openTestRepositories(path.join(root, 'retrohandler.sqlite'), testDatabase);
      store.romSources.saveScan(result('/roms', ['A', 'B']));
      store.romSources.saveScan(
        result('/roms', ['A'], [{ relativePath: 'unreadable', message: 'permission denied' }])
      );
      assert.deepEqual(
        store.roms.queryLibrary(query()).items.map((g) => g.name),
        ['A', 'B']
      );
      store.romSources.saveScan(result('/roms', ['A', 'C']));
      assert.deepEqual(
        store.roms.queryLibrary(query()).items.map((g) => g.name),
        ['A', 'C']
      );
      store.romSources.saveScan(result('/roms', ['A', 'C']));
      assert.equal(store.roms.queryLibrary(query()).total, 2);
      store.database.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
);

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  type DatabaseHandle,
  type Statement,
  QueryExecutor,
  SqlQueryRegistry
} from '../../src/main/components/sqlite';
import { openTestRepositories, type TestRepositories } from '../helpers/database';
import { SCHEMA_VERSION } from '../../src/main/database/schema';
import type { LibraryQuery, ScanResult } from '../../src/shared';

const importControl = { signal: new AbortController().signal, reportProgress: () => {} };

function adapter(file: string, readOnly = false): DatabaseHandle {
  const db = new DatabaseSync(file, { readOnly });
  return {
    pragma: (value) => db.exec(`PRAGMA ${value}`),
    exec: (value) => db.exec(value),
    prepare: (value) => db.prepare(value) as Statement,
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

async function fixture(run: (file: string) => void | Promise<void>): Promise<void> {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-schema-'));
  try {
    await run(path.join(root, 'retrohandler.sqlite'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function raw(file: string, run: (db: DatabaseSync) => void): void {
  const db = new DatabaseSync(file);
  try {
    run(db);
  } finally {
    db.close();
  }
}

async function useStore(file: string, run: (store: TestRepositories) => void | Promise<void>): Promise<void> {
  const store = openTestRepositories(file, adapter);
  try {
    await run(store);
  } finally {
    store.database.close();
  }
}

const SOURCE = 'C:/roms';
const ARTWORK = `${'a'.repeat(64)}.png`;
const HASHES = {
  size: 3,
  modifiedMs: 123,
  sha1: 'a'.repeat(40),
  md5: 'b'.repeat(32),
  crc32: 'c'.repeat(8)
};
const GAME = {
  id: 1,
  title: 'Example',
  platform: 'NES',
  released: '1991',
  description: 'Catalogue',
  developer: '',
  publisher: '',
  genre: ''
};
const scan: ScanResult = {
  source: SOURCE,
  systemId: 'nes',
  scannedAt: '2026-01-01T00:00:00Z',
  ignored: 0,
  games: [
    {
      id: 'a',
      name: 'Game_1',
      systemId: 'nes',
      folder: SOURCE,
      filename: 'a.nes',
      bytes: 3
    },
    {
      id: 'b',
      name: 'Game-1',
      systemId: 'nes',
      folder: SOURCE,
      filename: 'b.nes',
      bytes: 5
    }
  ]
};
const query = (overrides: Partial<LibraryQuery> = {}): LibraryQuery => ({
  systemId: null,
  search: '',
  sort: 'name',
  descending: false,
  offset: 0,
  limit: 20,
  ...overrides
});

async function populate(file: string): Promise<void> {
  await useStore(file, async (store) => {
    store.romSources.saveScan(scan);
    store.identification.importDat(
      {
        name: 'DAT',
        entries: [
          {
            game: 'Matched',
            file: 'a.nes',
            size: HASHES.size,
            sha1: HASHES.sha1,
            md5: HASHES.md5,
            crc32: HASHES.crc32
          }
        ]
      },
      false
    );
    store.identification.saveIdentification([
      {
        romId: 'a',
        status: 'verified',
        title: 'Matched',
        datName: 'DAT',
        fingerprint: HASHES
      }
    ]);
    store.metadata.saveMetadata('a', {
      title: 'Manual title',
      description: 'Keep this',
      released: '1992',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'launchbox',
      providerId: '1',
      providerSlug: null,
      artworkId: ARTWORK,
      systemOverride: 'snes'
    });
    assert.equal(await store.launchBoxWriter.write([GAME], importControl), 1);
  });
}

const TABLES = ['dat_entries', 'dat_sets', 'rom_files', 'rom_identifications', 'rom_metadata', 'rom_sources'];

function assertCanonical(file: string): void {
  raw(file, (db) => {
    assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, SCHEMA_VERSION);
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name"
      )
      .all();
    assert.deepEqual(
      tables.map((row) => row.name),
      TABLES
    );
    const metadataColumns = db.prepare('PRAGMA table_info(rom_metadata)').all();
    assert.ok(metadataColumns.some((column) => column.name === 'system_override_id'));
    assert.ok(!metadataColumns.some((column) => column.name === 'system_override'));
    assert.ok(
      db
        .prepare('PRAGMA table_info(rom_sources)')
        .all()
        .some((column) => column.name === 'system_id' && column.notnull === 1)
    );
    assert.ok(
      !db
        .prepare('PRAGMA table_info(rom_sources)')
        .all()
        .some((column) => column.name === 'system')
    );
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
  });
}

test('fresh database creates the complete initial schema at version 1', () =>
  fixture(async (file) => {
    const statements: string[] = [];
    const store = openTestRepositories(file, (filename) => {
      const db = adapter(filename);
      const exec = db.exec.bind(db);
      db.exec = (value) => {
        statements.push(value);
        exec(value);
      };
      return db;
    });
    store.database.close();
    assert.equal(SCHEMA_VERSION, 1);
    assert.equal(statements.length, 1);
    assert.ok(!statements[0].includes('ALTER TABLE'));
    assertCanonical(file);
  }));

test('reopening the initial schema preserves records without executing schema DDL', () =>
  fixture(async (file) => {
    await populate(file);
    const store = openTestRepositories(file, (filename) => {
      const db = adapter(filename);
      db.exec = () => {
        throw new Error('Existing databases must not execute schema DDL');
      };
      return db;
    });
    try {
      assert.equal(store.roms.queryLibrary(query()).total, 2);
      assert.equal(store.romSources.listRomSources()[0].rootPath, SOURCE);
      assert.equal(store.identification.matchFingerprint(HASHES).title, 'Matched');
      const game = store.roms.queryLibrary(query()).items.find((entry) => entry.filename === 'a.nes');
      assert.equal(game?.metadata?.artworkId, ARTWORK);
      assert.equal(game?.identificationStatus, 'verified');
      assert.equal(game?.metadata?.description, 'Keep this');
      assert.equal(game?.metadata?.providerId, '1');
      assert.equal(game?.systemId, 'snes');
      assert.equal(store.launchBox.getGame(1)?.title, GAME.title);
    } finally {
      store.database.close();
    }
    assertCanonical(file);
  }));

for (const version of [1, 6]) {
  test(`pre-release database version ${version} is rejected without overwriting records`, () =>
    fixture(async (file) => {
      raw(file, (db) => {
        db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); CREATE TABLE saved (value TEXT);');
        db.prepare('INSERT INTO schema_version VALUES (?)').run(version);
        db.prepare('INSERT INTO saved VALUES (?)').run('keep');
      });
      assert.throws(() => openTestRepositories(file, adapter), /Pre-release RetroHandler database/);
      raw(file, (db) => {
        assert.equal(db.prepare('SELECT version FROM schema_version').get()?.version, version);
        assert.equal(db.prepare('SELECT value FROM saved').get()?.value, 'keep');
        assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 0);
        assert.equal(
          db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'rom_sources'").get()?.n,
          0
        );
      });
    }));
}

test('future and unversioned nonempty databases are rejected without creating schema tables', () =>
  fixture(async (file) => {
    raw(file, (db) => db.exec("CREATE TABLE unrelated (value TEXT); INSERT INTO unrelated VALUES ('keep')"));
    assert.throws(() => openTestRepositories(file, adapter), /unversioned, nonempty/);
    raw(file, (db) => db.exec('PRAGMA user_version = 99'));
    assert.throws(() => openTestRepositories(file, adapter), /Unsupported.*99/);
    raw(file, (db) => {
      assert.equal(db.prepare('SELECT value FROM unrelated').get()?.value, 'keep');
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 99);
      assert.equal(
        db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'rom_sources'").get()?.n,
        0
      );
    });
  }));

test('failed initial version assignment rolls back schema creation and can be retried', () =>
  fixture(async (file) => {
    assert.throws(
      () =>
        openTestRepositories(file, (filename) => {
          const db = adapter(filename);
          const pragma = db.pragma.bind(db);
          db.pragma = (value) => {
            if (value.startsWith('user_version = ')) {
              throw new Error('Simulated version assignment failure');
            }
            return pragma(value);
          };
          return db;
        }),
      /Simulated version assignment failure/
    );
    raw(file, (db) => {
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 0);
      assert.equal(
        db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name NOT GLOB 'sqlite_*'").get()?.n,
        0
      );
    });
    await useStore(file, () => undefined);
    assertCanonical(file);
  }));

test('browse and bulk system assignment use identical bound filters', () =>
  fixture(async (file) => {
    await populate(file);
    await useStore(file, async (store) => {
      const filter = {
        systemId: 'snes',
        search: '_',
        identification: 'verified' as const
      };
      assert.equal(store.roms.queryLibrary(query(filter)).total, 1);
      assert.equal(store.metadata.bulkAssignSystem({ scope: 'filtered', filter }, 'gb'), 1);
      assert.equal(store.roms.queryLibrary(query({ systemId: 'gb', search: '_' })).total, 1);
      assert.equal(store.roms.queryLibrary(query({ identification: 'pending' })).total, 1);
      assert.equal(store.roms.queryLibrary(query({ search: "%' OR 1=1 --" })).total, 0);
      assert.throws(
        () => store.roms.queryLibrary(query({ sort: 'constructor' as LibraryQuery['sort'] })),
        /Invalid sort order/
      );
      assert.equal(store.roms.queryLibrary(query()).total, 2);
      assert.equal(store.roms.listSystems().find((row) => row.systemId === 'gb')?.count, 1);
      const game = store.roms.queryLibrary(query()).items.find((entry) => entry.filename === 'a.nes');
      assert.equal(game?.metadata?.artworkId, ARTWORK);
    });
  }));

test('database queries reject incomplete SQL templates', () =>
  fixture(async (file) => {
    await useStore(file, () => undefined);
    const db = adapter(file);
    try {
      const registry = new SqlQueryRegistry();
      registry.loadDirectory(path.join(__dirname, '../../src/main/database/queries'));
      const executor = new QueryExecutor(db, registry);
      assert.throws(() => executor.findAll('library.pageGames'), /requires explicit fragments/);
      assert.throws(() => registry.render('library.pageGames', { where: '' }), /Missing SQL fragment/);
      assert.throws(
        () => registry.render('library.countGames', { where: '', extra: '' }),
        /Invalid SQL template fragments/
      );
      assert.deepEqual(executor.findAll('rom-sources.listRomSources'), []);
    } finally {
      db.close();
    }
  }));

test('metadata edits, fingerprint cache, catalogue cancellation and cascade deletion retain their behavior', () =>
  fixture(async (file) => {
    await populate(file);
    await useStore(file, async (store) => {
      assert.deepEqual(store.identification.cachedFingerprint('a', HASHES.size, HASHES.modifiedMs), HASHES);
      assert.equal(store.identification.cachedFingerprint('a', HASHES.size, HASHES.modifiedMs + 1), null);
      assert.equal(store.identification.entriesForIdentification('nes').length, 1);
      const target = { romId: 'a' };
      assert.equal(
        store.metadata.bulkAssignSystem({ scope: 'selected', targets: [target, target] }, 'gb'),
        1
      );
      const metadata = store.roms
        .queryLibrary(query())
        .items.find((entry) => entry.filename === 'a.nes')?.metadata;
      assert.equal(metadata?.description, 'Keep this');
      assert.equal(metadata?.systemOverride, 'gb');
      assert.equal(store.metadata.bulkAssignSystem({ scope: 'selected', targets: [target] }, null), 1);
      assert.equal(store.roms.queryLibrary(query({ systemId: 'nes' })).total, 2);
      const controller = new AbortController();
      await assert.rejects(
        store.launchBoxWriter.write([{ ...GAME, id: 2, title: 'Cancelled' }], {
          signal: controller.signal,
          reportProgress: () => controller.abort()
        }),
        { name: 'AbortError' }
      );
      assert.equal(store.launchBox.getGame(2), null);
      assert.equal(store.launchBox.getGame(1)?.title, 'Example');
      store.romSources.removeRomSource(SOURCE);
      assert.equal(store.roms.queryLibrary(query()).total, 0);
      assert.equal(store.metadata.getReferencedArtworkIds().size, 0);
      assert.equal(store.identification.cachedFingerprint('a', HASHES.size, HASHES.modifiedMs), null);
      assert.equal(store.identification.matchFingerprint(HASHES).title, 'Matched');
    });
    assertCanonical(file);
  }));

test('LaunchBox owns an independent catalogue and the library never creates plugin tables', () =>
  fixture(async (file) => {
    const catalogue = path.join(path.dirname(file), 'launchbox.sqlite');
    await useStore(file, async (store) => {
      assert.throws(() => store.launchBox.search('Example', 'NES'), /catalogue is missing/);
      assert.throws(() => store.launchBox.getGame(1), /catalogue is missing/);
      assert.equal(existsSync(catalogue), false);
      assert.equal(await store.launchBoxWriter.write([GAME], importControl), 1);
    });
    assertCanonical(file);
    raw(catalogue, (db) => {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all();
      assert.deepEqual(
        tables.map((row) => row.name),
        ['games', 'refresh_info']
      );
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 4);
      assert.equal(db.prepare('SELECT title FROM games WHERE id = 1').get()?.title, GAME.title);
      db.exec('PRAGMA user_version = 2');
    });
    await useStore(file, async (store) => {
      assert.equal(store.roms.queryLibrary(query()).total, 0);
      assert.throws(() => store.launchBox.getGame(1), /Unsupported LaunchBox catalogue schema/);
    });
    raw(catalogue, (db) => {
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 2);
      assert.equal(db.prepare('SELECT title FROM games WHERE id = 1').get()?.title, GAME.title);
    });
    // Legacy tables are deliberately left alone; no automatic deletion or migration.
    raw(file, (db) => {
      db.exec(
        "CREATE TABLE launchbox_games (title TEXT); INSERT INTO launchbox_games VALUES ('old catalogue')"
      );
    });
    rmSync(catalogue);
    await useStore(file, async (store) => {
      assert.throws(() => store.launchBox.search('Example', 'NES'), /catalogue is missing/);
      assert.equal(existsSync(catalogue), false);
    });
    raw(file, (db) => {
      assert.equal(db.prepare('SELECT title FROM launchbox_games').get()?.title, 'old catalogue');
    });
  }));

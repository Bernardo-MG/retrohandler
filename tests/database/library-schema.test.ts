import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openLibraryDatabase, SqliteLibraryRepository } from '../../src/main/database';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

test('open and reopen the initial library schema with all reference catalogues and persisted releases', () =>
  withTestDirectory('library-schema-', (root) => {
    const filename = path.join(root, 'library.sqlite');
    const database = openLibraryDatabase(filename, sqliteTestAdapter);
    try {
      const executor = database.executor;
      assert.equal(
        executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version,
        1
      );
      assert.equal(
        executor.findRequired<{ count: number }>({
          sql: "SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*'"
        }).count,
        21
      );
      for (const table of ['genres', 'regions', 'languages']) {
        assert.ok(
          executor.findRequired<{ count: number }>({ sql: `SELECT count(*) AS count FROM ${table}` }).count >
            0
        );
      }
      executor.execute(
        { sql: 'INSERT INTO roms (id, system_id, title, path, entry_name) VALUES (?, ?, ?, ?, ?)' },
        'r',
        'nes',
        'Game',
        root,
        'game.nes'
      );
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
    } finally {
      database.close();
    }
    const reopened = openLibraryDatabase(filename, sqliteTestAdapter);
    try {
      assert.equal(new SqliteLibraryRepository(reopened.executor).findEntry('r')?.title, 'Game');
      assert.equal(new SqliteLibraryRepository(reopened.executor).statistics().total.romCount, 1);
    } finally {
      reopened.close();
    }
  }));

test('a previous version-1 library is rejected without migrating or dropping its records', () =>
  withTestDirectory('library-schema-', (root) => {
    const filename = path.join(root, 'previous.sqlite');
    const previous = sqliteTestAdapter(filename);
    previous.exec(
      "CREATE TABLE rom_sources (root_path TEXT); INSERT INTO rom_sources VALUES ('/games'); PRAGMA user_version = 1"
    );
    previous.close();
    assert.throws(
      () => openLibraryDatabase(filename, sqliteTestAdapter),
      /does not match the library schema/
    );
    const reopened = sqliteTestAdapter(filename);
    try {
      assert.equal(
        (reopened.prepare('SELECT root_path FROM rom_sources').get() as { root_path: string }).root_path,
        '/games'
      );
    } finally {
      reopened.close();
    }
  }));

test('unknown version, incomplete version-1 schema and unversioned nonempty database are rejected', () =>
  withTestDirectory('library-schema-', (root) => {
    for (const [name, sql] of [
      ['future', 'PRAGMA user_version = 2'],
      ['incomplete', 'CREATE TABLE roms (id TEXT); PRAGMA user_version = 1'],
      ['unversioned', 'CREATE TABLE unrelated (id INTEGER)']
    ]) {
      const filename = path.join(root, `${name}.sqlite`);
      const handle = sqliteTestAdapter(filename);
      handle.exec(sql);
      handle.close();
      assert.throws(
        () => openLibraryDatabase(filename, sqliteTestAdapter),
        /database version|library schema/
      );
    }
  }));

test('unexpected tables and views in a library database are rejected', () =>
  withTestDirectory('library-schema-', (root) => {
    for (const [name, sql] of [
      ['table', 'CREATE TABLE unrelated (id INTEGER)'],
      ['view', 'CREATE VIEW unrelated AS SELECT id FROM roms']
    ]) {
      const filename = path.join(root, `${name}.sqlite`);
      const database = openLibraryDatabase(filename, sqliteTestAdapter);
      database.close();
      const handle = sqliteTestAdapter(filename);
      handle.exec(sql);
      handle.close();
      assert.throws(
        () => openLibraryDatabase(filename, sqliteTestAdapter),
        /does not match the library schema/
      );
    }
  }));

test('a library database with invalid foreign keys is rejected without modifying its records', () =>
  withTestDirectory('library-schema-', (root) => {
    const filename = path.join(root, 'library.sqlite');
    const database = openLibraryDatabase(filename, sqliteTestAdapter);
    database.close();
    const handle = sqliteTestAdapter(filename);
    try {
      handle.pragma('foreign_keys = OFF');
      handle.exec("INSERT INTO rom_metadata (rom_id, description) VALUES ('missing', 'Preserve me')");
    } finally {
      handle.close();
    }
    assert.throws(() => openLibraryDatabase(filename, sqliteTestAdapter), /contains invalid relationships/);
    const reopened = sqliteTestAdapter(filename);
    try {
      assert.equal(
        (reopened.prepare('SELECT description FROM rom_metadata').get() as { description: string })
          .description,
        'Preserve me'
      );
    } finally {
      reopened.close();
    }
  }));

test('deleting a game ungroups its ROMs while deleting a ROM removes only its owned records', () =>
  withTestDirectory('library-schema-', (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const executor = database.executor;
      for (const sql of [
        "INSERT INTO games VALUES (1, 'Group')",
        "INSERT INTO roms (id, game_id, system_id, title, version, path, entry_name) VALUES ('r', 1, 'nes', 'ROM', NULL, '/games', 'r.nes')",
        "INSERT INTO rom_files (id, rom_id, relative_path, filename, bytes) VALUES (1, 'r', '.', 'r.nes', 1)",
        'INSERT INTO rom_contents VALUES (1, 1, NULL, 1)',
        "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '12345678')",
        "INSERT INTO rom_metadata (rom_id, description) VALUES ('r', 'Description')",
        "INSERT INTO rom_artworks VALUES ('r', 'cover', 'image.png')",
        "INSERT INTO companies VALUES (1, 'Company')",
        "INSERT INTO rom_developers VALUES ('r', 1)",
        "INSERT INTO rom_publishers VALUES ('r', 1)",
        "INSERT INTO rom_genres VALUES ('r', 'action')",
        "INSERT INTO rom_languages VALUES ('r', 'en')",
        "INSERT INTO rom_regions VALUES ('r', 'US')"
      ]) {
        executor.execute({ sql });
      }
      for (const sql of [
        'DELETE FROM companies WHERE id = 1',
        "DELETE FROM genres WHERE code = 'action'",
        "DELETE FROM languages WHERE code = 'en'",
        "DELETE FROM regions WHERE code = 'US'"
      ]) {
        assert.throws(() => executor.execute({ sql }), /FOREIGN KEY/i);
      }
      executor.execute({ sql: 'DELETE FROM games WHERE id = 1' });
      assert.equal(
        executor.findRequired<{ game_id: number | null }>({ sql: "SELECT game_id FROM roms WHERE id = 'r'" })
          .game_id,
        null
      );
      assert.equal(
        executor.findRequired<{ count: number }>({ sql: 'SELECT count(*) AS count FROM rom_contents' }).count,
        1
      );
      executor.execute({ sql: "DELETE FROM roms WHERE id = 'r'" });
      for (const table of [
        'rom_files',
        'rom_contents',
        'rom_fingerprints',
        'rom_metadata',
        'rom_artworks',
        'rom_developers',
        'rom_publishers',
        'rom_genres',
        'rom_languages',
        'rom_regions'
      ]) {
        assert.equal(
          executor.findRequired<{ count: number }>({ sql: `SELECT count(*) AS count FROM ${table}` }).count,
          0,
          table
        );
      }
      assert.equal(
        executor.findRequired<{ count: number }>({ sql: 'SELECT count(*) AS count FROM companies' }).count,
        1
      );
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
    } finally {
      database.close();
    }
  }));

test('DAT ownership permits multiple match candidates and rolls back cross-catalogue parents', () =>
  withTestDirectory('library-schema-', (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const executor = database.executor;
      for (const sql of [
        "INSERT INTO roms (id, game_id, system_id, title, version, path, entry_name) VALUES ('r', NULL, 'nes', 'ROM', NULL, '/games', 'r.nes')",
        "INSERT INTO rom_files (id, rom_id, relative_path, filename, bytes) VALUES (1, 'r', '.', 'r.nes', 1)",
        'INSERT INTO rom_contents VALUES (1, 1, NULL, 1)',
        "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '12345678')",
        "INSERT INTO dat_sets VALUES (1, 'First', 'nes'), (2, 'Second', 'nes')",
        "INSERT INTO dat_games VALUES (1, 1, 'Parent', NULL), (2, 1, 'Child', 1), (3, 2, 'Parent', NULL)",
        "INSERT INTO dat_entries VALUES (1, 1, 'a'), (2, 2, 'a'), (3, 3, 'a')",
        "INSERT INTO dat_fingerprints VALUES (1, 'crc32', '12345678'), (2, 'crc32', '12345678'), (3, 'crc32', '12345678')",
        'INSERT INTO rom_dat_matches VALUES (1, 1), (1, 2), (1, 3)'
      ]) {
        executor.execute({ sql });
      }
      assert.throws(() => executor.execute({ sql: 'INSERT INTO rom_dat_matches VALUES (1, 1)' }), /UNIQUE/i);
      assert.throws(
        () => executor.execute({ sql: "INSERT INTO dat_games VALUES (4, 2, 'Invalid', 1)" }),
        /FOREIGN KEY/i
      );
      assert.throws(
        () =>
          executor.transaction(() => {
            executor.execute({ sql: 'DELETE FROM dat_sets WHERE id = 1' });
            executor.execute({ sql: "INSERT INTO dat_games VALUES (4, 2, 'Invalid', 1)" });
          }),
        /FOREIGN KEY/i
      );
      assert.deepEqual(
        executor
          .findAll<{
            dat_entry_id: number;
          }>({ sql: 'SELECT dat_entry_id FROM rom_dat_matches ORDER BY dat_entry_id' })
          .map((row) => row.dat_entry_id),
        [1, 2, 3]
      );
      executor.execute({ sql: 'DELETE FROM dat_sets WHERE id = 1' });
      for (const table of [
        'dat_sets',
        'dat_games',
        'dat_entries',
        'dat_fingerprints',
        'rom_dat_matches',
        'rom_contents',
        'rom_fingerprints'
      ]) {
        assert.equal(
          executor.findRequired<{ count: number }>({ sql: `SELECT count(*) AS count FROM ${table}` }).count,
          1,
          table
        );
      }
      assert.deepEqual(
        executor
          .findAll<{ dat_entry_id: number }>({ sql: 'SELECT dat_entry_id FROM rom_dat_matches' })
          .map((row) => row.dat_entry_id),
        [3]
      );
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
    } finally {
      database.close();
    }
  }));

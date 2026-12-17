import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openCollectionDatabase, openDatabase, SqliteCollectionLibraryRepository } from '../../src/main/database';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

test('open and reopen the initial collection schema with all reference catalogues and persisted releases', () =>
  withTestDirectory('collection-schema-', (root) => {
    const filename = path.join(root, 'collection.sqlite');
    const database = openCollectionDatabase(filename, sqliteTestAdapter);
    try {
      const executor = database.executor;
      assert.equal(executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version, 1);
      assert.equal(executor.findRequired<{ count: number }>({ sql: "SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*'" }).count, 21);
      for (const table of ['genres', 'regions', 'languages']) {
        assert.ok(executor.findRequired<{ count: number }>({ sql: `SELECT count(*) AS count FROM ${table}` }).count > 0);
      }
      executor.execute({ sql: 'INSERT INTO roms (id, system_id, title, path, entry_name) VALUES (?, ?, ?, ?, ?)' }, 'r', 'nes', 'Game', root, 'game.nes');
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
    } finally {
      database.close();
    }
    const reopened = openCollectionDatabase(filename, sqliteTestAdapter);
    try {
      assert.equal(new SqliteCollectionLibraryRepository(reopened.executor).findEntry('r')?.title, 'Game');
      assert.equal(new SqliteCollectionLibraryRepository(reopened.executor).statistics().total.romCount, 1);
    } finally {
      reopened.close();
    }
  }));

test('a previous version-1 library is rejected without migrating or dropping its records', () =>
  withTestDirectory('collection-schema-', (root) => {
    const filename = path.join(root, 'previous.sqlite');
    const previous = openDatabase(filename, sqliteTestAdapter);
    try {
      previous.executor.execute({ sql: 'INSERT INTO rom_sources (root_path, system_id, scanned_at, ignored) VALUES (?, ?, ?, ?)' }, root, 'nes', '2026-01-01', 0);
    } finally {
      previous.close();
    }
    assert.throws(() => openCollectionDatabase(filename, sqliteTestAdapter), /does not match the collection model/);
    const reopened = openDatabase(filename, sqliteTestAdapter);
    try {
      assert.equal(reopened.executor.findRequired<{ count: number }>({ sql: 'SELECT count(*) AS count FROM rom_sources' }).count, 1);
    } finally {
      reopened.close();
    }
  }));

test('unknown version, incomplete version-1 schema and unversioned nonempty database are rejected', () =>
  withTestDirectory('collection-schema-', (root) => {
    for (const [name, sql] of [
      ['future', 'PRAGMA user_version = 2'],
      ['incomplete', 'CREATE TABLE roms (id TEXT); PRAGMA user_version = 1'],
      ['unversioned', 'CREATE TABLE unrelated (id INTEGER)']
    ]) {
      const filename = path.join(root, `${name}.sqlite`);
      const handle = sqliteTestAdapter(filename);
      handle.exec(sql);
      handle.close();
      assert.throws(() => openCollectionDatabase(filename, sqliteTestAdapter), /database version|collection model/);
    }
  }));

test('unexpected tables and views in a collection database are rejected', () =>
  withTestDirectory('collection-schema-', (root) => {
    for (const [name, sql] of [
      ['table', 'CREATE TABLE unrelated (id INTEGER)'],
      ['view', 'CREATE VIEW unrelated AS SELECT id FROM roms']
    ]) {
      const filename = path.join(root, `${name}.sqlite`);
      const database = openCollectionDatabase(filename, sqliteTestAdapter);
      database.close();
      const handle = sqliteTestAdapter(filename);
      handle.exec(sql);
      handle.close();
      assert.throws(() => openCollectionDatabase(filename, sqliteTestAdapter), /does not match the collection model/);
    }
  }));

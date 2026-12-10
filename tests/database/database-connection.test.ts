import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  DatabaseConnection,
  SqlQueryRegistry,
  UnsupportedJournalModeError,
  type DatabaseHandle,
  type Statement
} from '../../src/main/components/sqlite';

function adapt(db: DatabaseSync): DatabaseHandle {
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (operation) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = operation();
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

test('SQLite connections use only their supplied queries and have independent schemas and versions', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-sqlite-'));
  try {
    const file = path.join(root, 'catalogue.sql');
    writeFileSync(
      file,
      [
        '-- name: create',
        'CREATE TABLE games (id INTEGER PRIMARY KEY, title TEXT NOT NULL);',
        '-- name: insert',
        'INSERT INTO games VALUES (?, ?);',
        '-- name: find',
        'SELECT title FROM games WHERE id = ?;',
        '-- name: objects',
        "SELECT name FROM sqlite_master WHERE name NOT GLOB 'sqlite_*';",
        '-- name: version',
        'PRAGMA user_version;'
      ].join('\n')
    );
    const registry = new SqlQueryRegistry();
    registry.load('catalogue', file);
    const first = DatabaseConnection.open(path.join(root, 'first.sqlite'), registry, (filename) =>
      adapt(new DatabaseSync(filename))
    );
    try {
      const a = first.executor;
      assert.equal(a.queries, registry);
      assert.deepEqual(a.findAll('catalogue.objects'), []);
      assert.equal(a.findRequired<{ user_version: number }>('catalogue.version').user_version, 0);
      assert.throws(() => a.queries.sql('library.pageGames'), /Unknown SQL statement/);
      assert.throws(() => a.queries.sql('schema.create'), /Unknown SQL statement/);
      a.transaction(() => {
        a.executeBatch('catalogue.create');
        a.execute('catalogue.insert', 1, 'First');
        a.setUserVersion(2);
      });
      const second = DatabaseConnection.open(path.join(root, 'second.sqlite'), registry, (filename) =>
        adapt(new DatabaseSync(filename))
      );
      try {
        const b = second.executor;
        assert.notEqual(a, b);
        assert.equal(b.queries, registry);
        assert.deepEqual(b.findAll('catalogue.objects'), []);
        assert.equal(b.findRequired<{ user_version: number }>('catalogue.version').user_version, 0);
        b.transaction(() => {
          b.executeBatch('catalogue.create');
          b.execute('catalogue.insert', 1, 'Second');
          b.setUserVersion(3);
        });
        assert.equal(a.findRequired<{ title: string }>('catalogue.find', 1).title, 'First');
        assert.equal(b.findRequired<{ title: string }>('catalogue.find', 1).title, 'Second');
        assert.equal(a.findRequired<{ user_version: number }>('catalogue.version').user_version, 2);
        assert.equal(b.findRequired<{ user_version: number }>('catalogue.version').user_version, 3);
        for (const version of [-1, 1.5, Infinity, NaN, 0x80000000]) {
          assert.throws(() => b.setUserVersion(version), /Invalid SQLite schema version/);
        }
        assert.equal(b.findRequired<{ user_version: number }>('catalogue.version').user_version, 3);
      } finally {
        second.close();
      }
    } finally {
      first.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('SQLite connection closes the driver if connection setup fails', () => {
  const db = new DatabaseSync(':memory:');
  const handle = adapt(db);
  handle.pragma = () => {
    throw new Error('Simulated pragma failure');
  };
  assert.throws(
    () => DatabaseConnection.open(':memory:', new SqlQueryRegistry(), () => handle),
    /Simulated pragma failure/
  );
  assert.throws(() => db.prepare('SELECT 1'), /not open/i);
});

test('standalone databases use DELETE journaling and read-only connections do not create or modify files', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-sqlite-modes-'));
  try {
    const file = path.join(root, 'catalogue.sqlite');
    const registry = new SqlQueryRegistry();
    const factory = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const writer = DatabaseConnection.open(file, registry, factory, 'delete');
    try {
      const executor = writer.executor;
      assert.equal(
        executor.findRequired<{ journal_mode: string }>({ sql: 'PRAGMA journal_mode' }).journal_mode,
        'delete'
      );
      executor.setUserVersion(2);
    } finally {
      writer.close();
    }
    const reader = DatabaseConnection.open(file, registry, factory, 'readonly');
    try {
      const executor = reader.executor;
      assert.equal(
        executor.findRequired<{ journal_mode: string }>({ sql: 'PRAGMA journal_mode' }).journal_mode,
        'delete'
      );
      assert.equal(
        executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version,
        2
      );
      assert.throws(() => executor.setUserVersion(3), /readonly|read.only/i);
    } finally {
      reader.close();
    }
    const missing = path.join(root, 'missing');
    assert.throws(() =>
      DatabaseConnection.open(path.join(missing, 'catalogue.sqlite'), registry, factory, 'readonly')
    );
    assert.deepEqual(readdirSync(root), ['catalogue.sqlite']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('standalone read-only connections reject WAL before opening the driver or creating sidecars', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-sqlite-wal-'));
  try {
    const file = path.join(root, 'catalogue.sqlite');
    const database = new DatabaseSync(file);
    try {
      database.exec('PRAGMA journal_mode = WAL; CREATE TABLE games (id INTEGER PRIMARY KEY);');
    } finally {
      database.close();
    }
    assert.throws(
      () =>
        DatabaseConnection.open(
          file,
          new SqlQueryRegistry(),
          () => assert.fail('Unexpected driver open'),
          'readonly'
        ),
      UnsupportedJournalModeError
    );
    assert.deepEqual(readdirSync(root), ['catalogue.sqlite']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

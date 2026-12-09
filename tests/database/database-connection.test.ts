import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  DatabaseConnection,
  QueryRegistry,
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
    const registry = new QueryRegistry();
    registry.load('catalogue', file);
    const first = DatabaseConnection.open(path.join(root, 'first.sqlite'), registry, (filename) =>
      adapt(new DatabaseSync(filename))
    );
    try {
      const a = DatabaseConnection.executorFor(first);
      assert.deepEqual(a.findAll('catalogue.objects'), []);
      assert.equal(a.findRequired<{ user_version: number }>('catalogue.version').user_version, 0);
      assert.throws(() => a.sql('library.pageGames'), /Unknown SQL statement/);
      assert.throws(() => a.sql('schema.create'), /Unknown SQL statement/);
      a.transaction(() => {
        a.executeBatch('catalogue.create');
        a.execute('catalogue.insert', 1, 'First');
        a.setUserVersion(2);
      });
      const second = DatabaseConnection.open(path.join(root, 'second.sqlite'), registry, (filename) =>
        adapt(new DatabaseSync(filename))
      );
      try {
        const b = DatabaseConnection.executorFor(second);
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
    () => DatabaseConnection.open(':memory:', new QueryRegistry(), () => handle),
    /Simulated pragma failure/
  );
  assert.throws(() => db.prepare('SELECT 1'), /not open/i);
});

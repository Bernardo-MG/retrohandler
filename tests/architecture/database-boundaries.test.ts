import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src');
const databaseRoot = path.join(root, 'main', 'database');
const sqliteRoot = path.join(root, 'main', 'components', 'sqlite');
const sqliteConnection = path.join(sqliteRoot, 'database-connection.ts');
const launchBoxStorage = path.join(
  root,
  'main',
  'plugins',
  'implementations',
  'launchbox',
  'launchbox-storage.ts'
);
const launchBoxWriter = path.join(path.dirname(launchBoxStorage), 'launchbox-catalogue-writer.ts');
const compositionRoot = path.join(root, 'main', 'desktop', 'composition.ts');

function violations(filename: string, contents: string): string[] {
  return imports(filename, contents).filter((reference) => {
    if (/^(?:better-sqlite3|sqlite3|node:sqlite)(?:\/|$)/.test(reference)) {
      return filename !== sqliteConnection || reference !== 'better-sqlite3';
    }
    if (!reference.startsWith('.')) return false;
    const destination = path.resolve(path.dirname(filename), reference);
    if (inside(sqliteRoot, destination)) {
      return (
        !inside(sqliteRoot, filename) &&
        ((!inside(databaseRoot, filename) && filename !== launchBoxStorage && filename !== launchBoxWriter) ||
          destination !== sqliteRoot)
      );
    }
    if (!inside(databaseRoot, destination)) return false;
    return !inside(databaseRoot, filename) && (filename !== compositionRoot || destination !== databaseRoot);
  });
}

test('application persistence and reusable SQLite access remain within their package boundaries', () => {
  const files = sourceFiles(root, /\.(?:[cm]?[jt]s|[jt]sx)$/);
  assert.ok(files.includes(compositionRoot));
  assert.ok(files.includes(sqliteConnection));
  assert.ok(files.some((file) => inside(databaseRoot, file)));
  const issues = files.flatMap((file) =>
    violations(file, readFileSync(file, 'utf8')).map((ref) => `${path.relative(root, file)}: ${ref}`)
  );
  assert.deepEqual(
    issues,
    [],
    'Only composition accesses application persistence; database code uses the public SQLite component.'
  );
});

test('boundary checker catches type imports, dynamic imports and native driver requirements', () => {
  const file = path.join(root, 'main', 'settings', 'example.ts');
  assert.deepEqual(
    violations(
      file,
      `
    import type { DatabaseHandle } from '../components/sqlite/types';
    const db = require('better-sqlite3');
    import { DatabaseConnection } from '../components/sqlite';
    const registry = import('../components/sqlite/sql-query-registry');
    export type T = import('../components/sqlite/types').Statement;
    import type { ArtworkReferences } from '../contracts/persistence';
  `
    ),
    [
      '../components/sqlite/types',
      'better-sqlite3',
      '../components/sqlite',
      '../components/sqlite/sql-query-registry',
      '../components/sqlite/types'
    ]
  );
  assert.deepEqual(violations(compositionRoot, "import { openDatabase } from '../database';"), []);
  assert.deepEqual(violations(compositionRoot, "import { initializeSchema } from '../database/schema';"), [
    '../database/schema'
  ]);
});

test('application repositories use the public SQLite component and cannot load a native driver', () => {
  const file = path.join(databaseRoot, 'repositories', 'example.ts');
  assert.deepEqual(violations(file, "import { DatabaseConnection } from '../../components/sqlite';"), []);
  assert.deepEqual(
    violations(
      file,
      `
      import { QueryExecutor } from '../../components/sqlite/query-executor';
      const db = require('better-sqlite3');
    `
    ),
    ['../../components/sqlite/query-executor', 'better-sqlite3']
  );
  assert.deepEqual(violations(sqliteConnection, "const db = require('better-sqlite3');"), []);
  assert.deepEqual(violations(sqliteConnection, "import { openDatabase } from '../../database';"), [
    '../../database'
  ]);
});

test('LaunchBox persistence only accesses public SQLite infrastructure', () => {
  assert.deepEqual(
    violations(launchBoxStorage, "import { DatabaseConnection } from '../../../components/sqlite';"),
    []
  );
  assert.deepEqual(
    violations(launchBoxWriter, "import { DatabaseConnection } from '../../../components/sqlite';"),
    []
  );
  assert.deepEqual(
    violations(
      path.join(path.dirname(launchBoxStorage), 'sqlite-launchbox-repository.ts'),
      "import { DatabaseConnection } from '../../../components/sqlite';"
    ),
    ['../../../components/sqlite']
  );
  assert.deepEqual(
    violations(
      launchBoxStorage,
      `
      import { openDatabase } from '../../../database';
      import { QueryExecutor } from '../../../components/sqlite/query-executor';
      const db = require('better-sqlite3');
    `
    ),
    ['../../../database', '../../../components/sqlite/query-executor', 'better-sqlite3']
  );
  assert.deepEqual(
    violations(
      path.join(path.dirname(launchBoxStorage), 'launchbox-provider.ts'),
      "import { DatabaseConnection } from '../../../components/sqlite';"
    ),
    ['../../../components/sqlite']
  );
});

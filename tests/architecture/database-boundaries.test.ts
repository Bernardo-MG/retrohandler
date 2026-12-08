import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src');
const databaseRoot = path.join(root, 'main', 'database');
const compositionRoot = path.join(root, 'main', 'desktop', 'composition.ts');

function moduleReferences(filename: string, contents: string): string[] {
  const source = ts.createSourceFile(filename, contents, ts.ScriptTarget.Latest, true);
  const references: string[] = [];
  function add(node: ts.Node | undefined): void {
    if (node && ts.isStringLiteralLike(node)) references.push(node.text);
  }
  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isExternalModuleReference(node)) add(node.expression);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    if (ts.isCallExpression(node)) {
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require')
      ) {
        add(node.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return references;
}

function violations(filename: string, contents: string): string[] {
  if (inside(databaseRoot, filename)) return [];
  return moduleReferences(filename, contents).filter((reference) => {
    if (/^(?:better-sqlite3|sqlite3|node:sqlite)(?:\/|$)/.test(reference)) return true;
    if (!reference.startsWith('.')) return false;
    const destination = path.resolve(path.dirname(filename), reference);
    if (!inside(databaseRoot, destination)) return false;
    // Only the application composition root imports the database package's public entry point.
    return filename !== compositionRoot || destination !== databaseRoot;
  });
}

test('database access and internal imports are confined to the database package', () => {
  const files = sourceFiles(root, /\.(?:[cm]?[jt]s|[jt]sx)$/);
  assert.ok(files.includes(compositionRoot));
  assert.ok(files.some((file) => inside(databaseRoot, file)));
  const issues = files.flatMap((file) =>
    violations(file, readFileSync(file, 'utf8')).map((ref) => `${path.relative(root, file)}: ${ref}`)
  );
  assert.deepEqual(
    issues,
    [],
    'Only the composition root may import the public database package; use persistence contracts elsewhere.'
  );
});

test('boundary checker catches type imports, dynamic imports and native driver requirements', () => {
  const file = path.join(root, 'main', 'settings', 'example.ts');
  assert.deepEqual(
    violations(
      file,
      `
    import type { DatabaseHandle } from '../database/sql/types';
    const db = require('better-sqlite3');
    const registry = import('../database/sql/query-registry');
    export type T = import('../database/sql/types').Statement;
    import type { ArtworkReferences } from '../contracts/persistence';
  `
    ),
    ['../database/sql/types', 'better-sqlite3', '../database/sql/query-registry', '../database/sql/types']
  );
  assert.deepEqual(violations(compositionRoot, "import { openDatabase } from '../database';"), []);
  assert.deepEqual(
    violations(compositionRoot, "import { openDatabase } from '../database/database-connection';"),
    ['../database/database-connection']
  );
});

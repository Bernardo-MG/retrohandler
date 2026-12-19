import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const contractsRoot = path.join(mainRoot, 'contracts');
const componentsRoot = path.join(mainRoot, 'components');
const sqliteConnection = path.join(componentsRoot, 'sqlite', 'database-connection.ts');
const ipcRoot = path.join(mainRoot, 'ipc');
const shared = path.resolve(mainRoot, '../shared');
const domainRoot = path.resolve(mainRoot, '../domain');
const sharedContracts = path.resolve(mainRoot, '../contracts');

function referenceName(file: string, reference: string): string {
  return `${path.relative(mainRoot, file)}: ${reference}`;
}

function resolvesTo(file: string, reference: string, directory: string): boolean {
  return reference.startsWith('.') && inside(directory, path.resolve(path.dirname(file), reference));
}

function forbiddenExternal(reference: string): boolean {
  return /^(?:electron|better-sqlite3|sqlite3|node:sqlite)(?:\/|$)/.test(reference);
}

test('backend contracts have no feature or runtime dependencies', () => {
  const files = sourceFiles(contractsRoot);
  assert.ok(files.includes(path.join(contractsRoot, 'collection-export.ts')));
  assert.ok(files.includes(path.join(contractsRoot, 'persistence.ts')));
  const violations: string[] = [];
  for (const file of files) {
    for (const reference of imports(file)) {
      const target = path.resolve(path.dirname(file), reference);
      if (
        !reference.startsWith('.') ||
        (!inside(contractsRoot, target) &&
          !inside(componentsRoot, target) &&
          !inside(sharedContracts, target) &&
          !inside(domainRoot, target) &&
          target !== shared)
      ) {
        violations.push(referenceName(file, reference));
      }
    }
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly) {
        violations.push(referenceName(file, statement.getText(source)));
      }
      if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && !statement.isTypeOnly) {
        violations.push(referenceName(file, statement.getText(source)));
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('backend features and reusable components do not depend on desktop transport or database adapters', () => {
  const packages = [
    'components',
    'contracts',
    'identification',
    'plugins',
    'rom',
    'scanner',
    'services',
    'systems'
  ];
  const files = packages.flatMap((name) => sourceFiles(path.join(mainRoot, name)));
  const forbidden = ['app', 'desktop', 'ipc', 'database', 'main', 'settings/settings-ipc'].map((name) =>
    path.join(mainRoot, name)
  );
  const violations = files.flatMap((file) =>
    imports(file)
      .filter(
        (reference) =>
          (forbiddenExternal(reference) && !(file === sqliteConnection && reference === 'better-sqlite3')) ||
          forbidden.some((directory) => resolvesTo(file, reference, directory))
      )
      .map((reference) => referenceName(file, reference))
  );
  assert.deepEqual(violations, []);
});

test('IPC feature dependencies use public package entry points, not persistence or concrete implementations', () => {
  const publicPackages = ['plugins/export', 'identification', 'plugins/capabilities', 'services/library'].map(
    (name) => path.join(mainRoot, name)
  );
  const database = path.join(mainRoot, 'database');
  const violations = sourceFiles(ipcRoot).flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (!reference.startsWith('.')) {
          return /^(?:better-sqlite3|sqlite3|node:sqlite)(?:\/|$)/.test(reference);
        }
        const target = path.resolve(path.dirname(file), reference);
        return (
          inside(database, target) ||
          inside(contractsRoot, target) ||
          publicPackages.some((directory) => inside(directory, target) && target !== directory)
        );
      })
      .map((reference) => referenceName(file, reference))
  );
  assert.deepEqual(violations, []);
});

test('archive consumers depend only on the public archive API', () => {
  const archivesRoot = path.join(componentsRoot, 'archives');
  const composition = path.join(mainRoot, 'desktop/composition.ts');
  const launchBox = path.join(mainRoot, 'plugins/implementations/launchbox/launchbox.ts');
  const compositionNames = new Set(['CompositeArchiveReader', 'ZipArchiveReader', 'SevenZipArchiveReader']);
  const implementationNames = new Set([
    'ArchiveFormatReader',
    'CompositeArchiveReader',
    'ZipArchiveReader',
    'SevenZipArchiveReader',
    'SevenZipExtractor',
    'ZipCentralDirectory',
    'ZipEntryStream',
    'resolveSevenZipExecutable',
    'RETROHANDLER_7ZIP'
  ]);
  const violations: string[] = [];
  const files = sourceFiles(path.dirname(mainRoot)).filter((file) => !inside(archivesRoot, file));
  for (const file of files) {
    for (const reference of imports(file)) {
      const target = path.resolve(path.dirname(file), reference);
      if (resolvesTo(file, reference, archivesRoot) && target !== archivesRoot) {
        violations.push(referenceName(file, reference));
      }
    }
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if (
        (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
        implementationNames.has(node.text) &&
        !(file === composition && compositionNames.has(node.text)) &&
        !(file === launchBox && node.text === 'ZipArchiveReader')
      ) {
        violations.push(referenceName(file, node.text));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});

test('archive readers are composed directly without an archive reader factory', () => {
  assert.equal(existsSync(path.join(componentsRoot, 'archives/archive-reader-factory.ts')), false);
  const composition = readFileSync(path.join(mainRoot, 'desktop/composition.ts'), 'utf8');
  assert.match(composition, /new CompositeArchiveReader\(\[\s*new ZipArchiveReader\(/);
  assert.match(composition, /new SevenZipArchiveReader\(\)/);
  const launchBox = readFileSync(
    path.join(mainRoot, 'plugins/implementations/launchbox/launchbox.ts'),
    'utf8'
  );
  assert.match(launchBox, /new LaunchBoxDownloader\(\s*new ZipArchiveReader\(/);
  assert.match(launchBox, /maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES/);
  assert.match(launchBox, /maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES/);
  assert.doesNotMatch(launchBox, /CompositeArchiveReader|SevenZipArchiveReader/);
  assert.doesNotMatch(composition, /MAX_LAUNCHBOX_(?:ARCHIVE|XML)_BYTES/);
});

test('image consumers use the public image API rather than implementation modules', () => {
  const imagesRoot = path.join(componentsRoot, 'images');
  const formerRoot = path.join(componentsRoot, 'artwork');
  const violations = sourceFiles(path.dirname(mainRoot))
    .filter((file) => !inside(imagesRoot, file))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          const target = path.resolve(path.dirname(file), reference);
          return (
            resolvesTo(file, reference, formerRoot) ||
            (resolvesTo(file, reference, imagesRoot) && target !== imagesRoot)
          );
        })
        .map((reference) => referenceName(file, reference))
    );
  assert.deepEqual(violations, []);
});

test('utilities depend only on standard libraries and other utilities', () => {
  const utilsRoot = path.join(mainRoot, 'utils');
  const violations = sourceFiles(utilsRoot).flatMap((file) =>
    imports(file)
      .filter((reference) => !reference.startsWith('node:') && !resolvesTo(file, reference, utilsRoot))
      .map((reference) => referenceName(file, reference))
  );
  assert.deepEqual(violations, []);
});

test('scanner consumers use the public scanner API rather than implementation modules', () => {
  const scannerRoot = path.join(mainRoot, 'scanner');
  const violations = sourceFiles(path.dirname(mainRoot))
    .filter((file) => !inside(scannerRoot, file))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          const target = path.resolve(path.dirname(file), reference);
          return resolvesTo(file, reference, scannerRoot) && target !== scannerRoot;
        })
        .map((reference) => referenceName(file, reference))
    );
  assert.deepEqual(violations, []);
});

test('desktop window preferences belong to the composed window manager', () => {
  const desktop = path.join(mainRoot, 'desktop');
  assert.equal(existsSync(path.join(desktop, 'window/window-preferences.ts')), false);
  const application = readFileSync(path.join(desktop, 'application.ts'), 'utf8');
  assert.match(application, /new WindowManager\(core\.settings\)/);
  const manager = readFileSync(path.join(desktop, 'window/window-manager.ts'), 'utf8');
  assert.match(manager, /export class WindowManager/);
  assert.match(manager, /this\.settings\.snapshot\(\)/);
  assert.match(manager, /this\.settings\.saveWindow\(/);
});

test('normal startup and package verification use the same desktop composition', () => {
  const desktop = path.join(mainRoot, 'desktop');
  const application = readFileSync(path.join(desktop, 'application.ts'), 'utf8');
  const smoke = readFileSync(path.join(desktop, 'verification/package-smoke.ts'), 'utf8');
  for (const source of [application, smoke]) {
    assert.match(source, /\bcreateCollectionDesktop\(/);
    assert.doesNotMatch(source, /\bregister\w+Ipc\(/);
  }
  assert.doesNotMatch(smoke, /\.romSources\b/);
});

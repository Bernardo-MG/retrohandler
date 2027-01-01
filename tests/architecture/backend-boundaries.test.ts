import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const componentsRoot = path.join(mainRoot, 'components');
const sqliteConnection = path.join(componentsRoot, 'sqlite', 'database-connection.ts');
const ipcFiles = sourceFiles(mainRoot).filter((file) => file.endsWith('-ipc.ts'));
const isTransport = (file: string): boolean =>
  /(?:-ipc|-ipc-validation|library-validation|export-validation)$/.test(file) ||
  inside(path.join(mainRoot, 'ipc'), file);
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

test('application ports have no implementation or runtime dependencies', () => {
  const files = [
    'identification/identification-reader.ts',
    'library/library-ports.ts',
    'metadata/metadata-editor-port.ts',
    'export/library-export-reader.ts'
  ].map((file) => path.join(mainRoot, file));
  const violations: string[] = [];
  for (const file of files) {
    for (const reference of imports(file)) {
      const target = path.resolve(path.dirname(file), reference);
      if (
        !reference.startsWith('.') ||
        (target !== path.join(mainRoot, 'plugins/capabilities') &&
          !inside(componentsRoot, target) &&
          !inside(sharedContracts, target) &&
          !inside(domainRoot, target))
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
    'identification',
    'plugins',
    'rom',
    'scanning',
    'library',
    'metadata',
    'export',
    'settings',
    'systems'
  ];
  const files = packages
    .flatMap((name) => sourceFiles(path.join(mainRoot, name)))
    .filter((file) => !isTransport(file.replace(/\.ts$/, '')));
  const forbidden = ['app', 'desktop', 'ipc', 'database', 'main', 'settings/settings-ipc'].map((name) =>
    path.join(mainRoot, name)
  );
  const violations = files.flatMap((file) =>
    imports(file)
      .filter(
        (reference) =>
          (forbiddenExternal(reference) && !(file === sqliteConnection && reference === 'better-sqlite3')) ||
          forbidden.some((directory) => resolvesTo(file, reference, directory)) ||
          (reference.startsWith('.') && isTransport(path.resolve(path.dirname(file), reference)))
      )
      .map((reference) => referenceName(file, reference))
  );
  assert.deepEqual(violations, []);
});

test('IPC feature dependencies avoid database adapters and concrete plugin implementations', () => {
  const publicPackages = ['plugins/capabilities'].map((name) => path.join(mainRoot, name));
  const database = path.join(mainRoot, 'database');
  const violations = ipcFiles.flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (!reference.startsWith('.')) {
          return /^(?:better-sqlite3|sqlite3|node:sqlite)(?:\/|$)/.test(reference);
        }
        const target = path.resolve(path.dirname(file), reference);
        return (
          inside(database, target) ||
          inside(path.join(mainRoot, 'plugins', 'implementations'), target) ||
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

test('archive readers are composed directly', () => {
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
  const violations = sourceFiles(path.dirname(mainRoot))
    .filter((file) => !inside(imagesRoot, file))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          const target = path.resolve(path.dirname(file), reference);
          return resolvesTo(file, reference, imagesRoot) && target !== imagesRoot;
        })
        .map((reference) => referenceName(file, reference))
    );
  assert.deepEqual(violations, []);
});

test('cancellation component has no application dependencies', () => {
  assert.deepEqual(imports(path.join(componentsRoot, 'cancellation.ts')), []);
});

test('scanner consumers use the public scanner API rather than implementation modules', () => {
  const scannerRoot = path.join(mainRoot, 'scanning');
  const violations = sourceFiles(path.dirname(mainRoot))
    .filter((file) => !inside(scannerRoot, file))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          const target = path.resolve(path.dirname(file), reference);
          return (
            resolvesTo(file, reference, scannerRoot) &&
            target !== scannerRoot &&
            target !== path.join(scannerRoot, 'rom-scan-service')
          );
        })
        .map((reference) => referenceName(file, reference))
    );
  assert.deepEqual(violations, []);
});

test('desktop window preferences belong to the composed window manager', () => {
  const desktop = path.join(mainRoot, 'desktop');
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
    assert.match(source, /\bcreateDesktop\(/);
    assert.doesNotMatch(source, /\bregister\w+Ipc\(/);
  }
});

test('reusable components depend only on infrastructure and the shared image identity rule', () => {
  const imageIdentity = path.join(domainRoot, 'model/image-identity');
  const violations = sourceFiles(componentsRoot).flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (!reference.startsWith('.')) return false;
        const target = path.resolve(path.dirname(file), reference);
        return !inside(componentsRoot, target) && target !== imageIdentity;
      })
      .map((reference) => referenceName(file, reference))
  );
  assert.deepEqual(violations, []);
});

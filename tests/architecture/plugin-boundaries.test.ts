import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const pluginsRoot = path.join(mainRoot, 'plugins');
const implementationsRoot = path.join(pluginsRoot, 'implementations');
const packages = readdirSync(implementationsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(implementationsRoot, entry.name));
const composition = path.join(mainRoot, 'desktop', 'composition.ts');
const configurations = path.join(mainRoot, 'desktop', 'builtin-configurations.ts');

test('application contracts have explicit owners instead of a generic shared module', () => {
  const root = path.dirname(mainRoot);
  assert.equal(existsSync(path.join(root, 'shared.ts')), false);
  for (const [file, names] of Object.entries({
    settings: ['AppSettings', 'SettingsPatch', 'SettingsSnapshot', 'LibraryPreferences'],
    systems: ['SystemDefinition', 'SystemCatalogueDefinition', 'SystemConfigurationSnapshot'],
    storage: ['StorageInfo', 'CacheCleanupReceipt'],
    library: ['SystemCount']
  })) {
    const source = readFileSync(path.join(root, 'contracts', `${file}.ts`), 'utf8');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const declarations = tree.statements.filter(
      (statement) => ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
    );
    for (const name of names) {
      assert.ok(
        declarations.some((statement) => statement.name.text === name),
        `${file}: ${name}`
      );
    }
  }
});

test('plugin contracts are separate from implementation packages', () => {
  const sourceRoot = path.dirname(mainRoot);
  const contractsRoot = path.join(sourceRoot, 'contracts', 'plugins');
  for (const name of [
    'configuration.ts',
    'metadata.ts',
    'artwork.ts',
    'metadata-catalogue.ts',
    'export.ts'
  ]) {
    assert.ok(existsSync(path.join(contractsRoot, name)));
  }
  for (const file of sourceFiles(contractsRoot)) {
    const source = readFileSync(file, 'utf8');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const imports = tree.statements.filter(ts.isImportDeclaration);
    if (path.basename(file) === 'metadata.ts') {
      assert.deepEqual(
        imports.map((statement) => statement.getText(tree)),
        [
          "import type { RegistryIdentity } from '../registry-identity';",
          "import type { MetadataFields } from '../metadata';",
          "import type { RomMetadataFields } from '../rom-metadata';"
        ]
      );
    } else if (path.basename(file) === 'export.ts') {
      assert.deepEqual(
        imports.map((statement) => statement.getText(tree)),
        [
          "import type { RegistryIdentity } from '../registry-identity';",
          "import { isSystemId } from '../system-id';"
        ]
      );
    } else if (path.basename(file) === 'artwork.ts') {
      assert.deepEqual(
        imports.map((statement) => statement.getText(tree)),
        [
          "import type { RegistryIdentity } from '../registry-identity';",
          "import type { ArtworkType } from '../rom-metadata';"
        ]
      );
    } else if (['configuration.ts', 'metadata-catalogue.ts'].includes(path.basename(file))) {
      assert.deepEqual(
        imports.map((statement) => statement.getText(tree)),
        ["import type { RegistryIdentity } from '../registry-identity';"]
      );
    } else {
      assert.deepEqual(imports, []);
    }
    assert.ok(tree.statements.every((statement) => !ts.isExportDeclaration(statement)));
    assert.doesNotMatch(source, /\b(?:launchbox|libretro|retropie)\b/i);
  }
});

test('built-in configuration construction belongs to the desktop composition layer', () => {
  assert.ok(existsSync(configurations));
  for (const directory of packages) {
    const name = path.basename(directory);
    assert.ok(existsSync(path.join(directory, `${name}-configuration.ts`)));
  }
  assert.equal(existsSync(path.join(pluginsRoot, 'identities.ts')), false);
  assert.equal(existsSync(path.join(pluginsRoot, 'defaults.ts')), false);
});

test('application settings are independent of main-process implementation modules', () => {
  const settings = path.resolve(mainRoot, '../settings');
  const violations = sourceFiles(settings).flatMap((file) =>
    imports(file)
      .filter(
        (reference) =>
          reference.startsWith('.') && inside(mainRoot, path.resolve(path.dirname(file), reference))
      )
      .map((reference) => `${path.relative(settings, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

function mainExport(entry: string, contents: string, name: string): string | undefined {
  const source = ts.createSourceFile(entry, contents, ts.ScriptTarget.Latest, true);
  const [statement] = source.statements;
  if (
    source.statements.length !== 1 ||
    !statement ||
    !ts.isExportDeclaration(statement) ||
    statement.isTypeOnly ||
    !statement.moduleSpecifier ||
    !ts.isStringLiteral(statement.moduleSpecifier) ||
    statement.moduleSpecifier.text !== `./${name}` ||
    !statement.exportClause ||
    !ts.isNamedExports(statement.exportClause) ||
    statement.exportClause.elements.length !== 1
  ) {
    return undefined;
  }
  const [element] = statement.exportClause.elements;
  return !element.isTypeOnly && !element.propertyName && element.name.text.toLowerCase() === name
    ? element.name.text
    : undefined;
}

test('every plugin exposes exactly its named main class through the public package entry point', () => {
  assert.ok(packages.length > 0);
  for (const directory of packages) {
    const name = path.basename(directory);
    const entry = path.join(directory, 'index.ts');
    const main = path.join(directory, `${name}.ts`);
    const exported = mainExport(entry, readFileSync(entry, 'utf8'), name);
    assert.ok(exported, `${name}: expected one named main export`);
    const source = ts.createSourceFile(main, readFileSync(main, 'utf8'), ts.ScriptTarget.Latest, true);
    const declaration = source.statements.find(ts.isClassDeclaration);
    assert.equal(declaration?.name?.text, exported);
    assert.ok(declaration?.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));
    assert.ok(
      declaration?.heritageClauses?.some((clause) => clause.token === ts.SyntaxKind.ImplementsKeyword)
    );
  }
});

test('plugin entry inspection rejects extra, aliased, wildcard and type-only exports', () => {
  const entry = 'example/index.ts';
  assert.equal(mainExport(entry, "export { Example } from './example';", 'example'), 'Example');
  for (const source of [
    "export { Example, Internal } from './example';",
    "export { Internal as Example } from './example';",
    "export * from './example';",
    "export type { Example } from './example';",
    "export { type Example } from './example';",
    "export { Example } from './internal';",
    "export { Example } from './example'; export const extra = 1;"
  ]) {
    assert.equal(mainExport(entry, source, 'example'), undefined, source);
  }
});

test('concrete plugins are isolated and reached only through public entry points', () => {
  const sourceRoot = path.dirname(mainRoot);
  const violations: string[] = [];
  for (const file of sourceFiles(sourceRoot)) {
    for (const reference of imports(file)) {
      if (reference.startsWith('.')) {
        const target = path.resolve(path.dirname(file), reference);
        const plugin = packages.find((directory) => inside(directory, target));
        if (plugin && !inside(plugin, file)) {
          const mainEntry = file === composition && target === plugin;
          // Configuration definitions can be loaded without initializing provider modules.
          const configurationEntry =
            file === configurations && target === path.join(plugin, `${path.basename(plugin)}-configuration`);
          if (!mainEntry && !configurationEntry) {
            violations.push(`${path.relative(sourceRoot, file)}: ${reference}`);
          }
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('application and plugin consumers access capabilities through their public entry point', () => {
  const capabilities = path.join(pluginsRoot, 'capabilities');
  const violations = sourceFiles(path.dirname(mainRoot))
    .filter((file) => !inside(capabilities, file))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          if (!reference.startsWith('.')) return false;
          const target = path.resolve(path.dirname(file), reference);
          return inside(capabilities, target) && target !== capabilities;
        })
        .map((reference) => `${path.relative(mainRoot, file)}: ${reference}`)
    );
  assert.deepEqual(violations, []);
});

test('plugin implementations do not coordinate application workflows or register capabilities', () => {
  const forbidden = ['plugins/export', 'services', 'contracts/persistence', 'components/registry'].map(
    (name) => path.join(mainRoot, name)
  );
  const violations = packages.flatMap((directory) =>
    sourceFiles(directory).flatMap((file) =>
      imports(file)
        .filter(
          (reference) =>
            reference.startsWith('.') &&
            forbidden.some((target) => inside(target, path.resolve(path.dirname(file), reference)))
        )
        .map((reference) => `${path.relative(mainRoot, file)}: ${reference}`)
    )
  );
  assert.deepEqual(violations, []);
});

test('plugin implementations use instance methods rather than static class helpers', () => {
  const violations: string[] = [];
  for (const file of packages.flatMap((directory) => sourceFiles(directory))) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if (
        ts.isMethodDeclaration(node) &&
        node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword)
      ) {
        violations.push(`${path.relative(mainRoot, file)}: ${node.name.getText(source)}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});

test('plugin, component, database, identification and settings modules do not mix classes and standalone functions', () => {
  const violations: string[] = [];
  const files = [
    ...sourceFiles(pluginsRoot),
    ...sourceFiles(path.join(mainRoot, 'components')),
    ...sourceFiles(path.join(mainRoot, 'database')),
    ...sourceFiles(path.join(mainRoot, 'settings')),
    ...sourceFiles(path.join(mainRoot, 'identification', 'rom'))
  ];
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    let classes = 0;
    function visit(node: ts.Node): void {
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
        classes++;
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    const hasStandaloneFunction = source.statements.some(
      (statement) =>
        ts.isFunctionDeclaration(statement) ||
        (ts.isVariableStatement(statement) &&
          statement.declarationList.declarations.some(
            ({ initializer }) =>
              initializer !== undefined &&
              (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
          ))
    );
    if (classes > 1 || (classes === 1 && hasStandaloneFunction)) {
      violations.push(path.relative(mainRoot, file));
    }
  }
  assert.deepEqual(violations, []);
});

test('stream verification uses composition instead of Transform subclasses', () => {
  const violations: string[] = [];
  for (const file of sourceFiles(path.join(mainRoot, 'components'))) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
        for (const clause of node.heritageClauses ?? []) {
          if (
            clause.token === ts.SyntaxKind.ExtendsKeyword &&
            clause.types.some(({ expression }) => expression.getText(source) === 'Transform')
          ) {
            violations.push(path.relative(mainRoot, file));
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});

test('plugin capability interfaces do not depend on implementations or export workflows', () => {
  const capabilities = path.join(pluginsRoot, 'capabilities');
  const implementations = path.join(pluginsRoot, 'implementations');
  const exportRoot = path.join(mainRoot, 'plugins', 'export');
  const violations = sourceFiles(capabilities).flatMap((file) =>
    imports(file)
      .filter((fileName) => {
        const target = path.resolve(path.dirname(file), fileName);
        return inside(implementations, target) || inside(exportRoot, target);
      })
      .map((fileName) => `${path.relative(mainRoot, file)}: ${fileName}`)
  );
  assert.deepEqual(violations, []);
});

test('LaunchBox catalogue acquisition and XML reading are independent of persistence', () => {
  const root = path.join(pluginsRoot, 'implementations', 'launchbox');
  const references = (name: string) => imports(path.join(root, `${name}.ts`));
  const downloader = references('launchbox-downloader');
  assert.ok(downloader.includes('../../../components/archives'));
  assert.ok(downloader.includes('../../../components/http/http-client'));
  assert.ok(
    downloader.every((reference) => !reference.startsWith('./') || reference === './launchbox-types')
  );
  const parser = references('launchbox-parser');
  assert.ok(parser.includes('saxes'));
  assert.ok(parser.includes('node:fs'));
  assert.ok(parser.every((reference) => !/archives|http|sqlite|downloader|database/.test(reference)));
  assert.equal(existsSync(path.join(root, 'launchbox-game-reader.ts')), false);
  assert.equal(existsSync(path.join(root, 'launchbox-game-parser.ts')), false);
  const manager = references('launchbox');
  assert.ok(manager.includes('./launchbox-downloader'));
  assert.ok(manager.includes('./launchbox-parser'));
  assert.ok(manager.includes('../../../components/archives'));
  assert.ok(manager.includes('../../../components/http/http-client'));
  assert.ok(manager.every((reference) => !/sqlite|^node:fs/.test(reference)));
});

test('LaunchBox database owns persistence without depending on acquisition or parsing', () => {
  const root = path.join(pluginsRoot, 'implementations', 'launchbox');
  const database = path.join(root, 'launchbox-database.ts');
  assert.ok(imports(database).includes('../../../components/sqlite'));
  assert.ok(
    imports(database).every((reference) => !/downloader|reader|parser|catalogue-manager/.test(reference))
  );
  assert.ok(
    imports(path.join(root, 'launchbox.ts')).every(
      (reference) => !/components\/sqlite|^node:fs/.test(reference)
    )
  );
  const source = ts.createSourceFile(database, readFileSync(database, 'utf8'), ts.ScriptTarget.Latest, true);
  const declaration = source.statements.find(ts.isClassDeclaration);
  assert.ok(declaration);
  assert.deepEqual(
    declaration.members
      .filter(ts.isMethodDeclaration)
      .filter((method) => method.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.PublicKeyword))
      .map((method) => method.name.getText(source)),
    ['search', 'getGame', 'getCatalogueStatus', 'refreshInfo', 'write']
  );
});

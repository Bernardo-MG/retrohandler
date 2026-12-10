import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const pluginsRoot = path.join(mainRoot, 'plugins');
const packages = ['launchbox', 'libretro', 'retropie'].map((name) =>
  path.join(pluginsRoot, 'implementations', name)
);
const composition = path.join(mainRoot, 'desktop', 'composition.ts');
const configurations = path.join(mainRoot, 'desktop', 'builtin-configurations.ts');

test('shared.ts does not own or re-export plugin infrastructure', () => {
  const source = readFileSync(path.resolve(mainRoot, '../shared.ts'), 'utf8');
  assert.doesNotMatch(
    source,
    /\b(?:Plugin[A-Z]\w*|MetadataCatalogue[A-Z]\w*|metadataCatalogueActionIds|DesktopApi)\b/
  );
  assert.doesNotMatch(source, /\b(?:launchbox|libretro|retropie)\b/i);
  assert.doesNotMatch(
    source,
    /\b(?:listPlugins|listMetadataCatalogueProviders|getMetadataCatalogueStatus|refreshMetadataCatalogue|cancelMetadataCatalogueUpdate|onMetadataCatalogueProgress|getPluginConfiguration|savePluginConfiguration|resetPluginConfiguration)\b/
  );
  const references = imports(path.resolve(mainRoot, '../shared.ts'), source);
  assert.ok(references.every((reference) => !reference.split('/').includes('plugins')));
  assert.doesNotMatch(
    source,
    /\b(?:ExportOptions|ExportFile|ExportPlan|ExportReceipt|isExportMappingValue)\b/
  );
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
          "import type { MetadataFields } from '../metadata';"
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
    } else if (['configuration.ts', 'metadata-catalogue.ts', 'artwork.ts'].includes(path.basename(file))) {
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
    assert.ok(existsSync(path.join(directory, `${name}-identity.ts`)));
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

test('concrete plugins are isolated and reached only through public entry points', () => {
  for (const directory of packages) {
    assert.ok(existsSync(path.join(directory, 'index.ts')));
    assert.ok(existsSync(path.join(directory, `${path.basename(directory)}.ts`)));
  }
  const violations: string[] = [];
  for (const file of sourceFiles(mainRoot)) {
    for (const reference of imports(file)) {
      if (reference.startsWith('.')) {
        const target = path.resolve(path.dirname(file), reference);
        const plugin = packages.find((directory) => inside(directory, target));
        if (plugin && !inside(plugin, file)) {
          const allowed = file === composition || file === configurations;
          // Configuration definitions can be loaded without initializing provider modules.
          const configurationEntry =
            file === configurations && target === path.join(plugin, `${path.basename(plugin)}-configuration`);
          if (!allowed || (target !== plugin && !configurationEntry)) {
            violations.push(`${path.relative(mainRoot, file)}: ${reference}`);
          }
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('plugin, component, database, ROM strategy and settings modules do not mix classes and standalone functions', () => {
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
    downloader.every((reference) => !reference.startsWith('./') || reference === './launchbox-refresh-info')
  );
  const reader = references('launchbox-game-reader');
  assert.ok(reader.includes('./launchbox-game-parser'));
  assert.ok(
    reader.every((reference) => !/archives|http|sqlite|downloader|catalogue-manager/.test(reference))
  );
  const manager = references('launchbox');
  assert.ok(manager.includes('./launchbox-downloader'));
  assert.ok(manager.includes('./launchbox-game-reader'));
  assert.ok(manager.every((reference) => !/archives|http|sqlite|game-parser|^node:fs/.test(reference)));
});

test('LaunchBox construction and repository queries are independent', () => {
  const root = path.join(pluginsRoot, 'implementations', 'launchbox');
  const repository = path.join(root, 'sqlite-launchbox-repository.ts');
  const writer = path.join(root, 'launchbox-catalogue-writer.ts');
  const storage = path.join(root, 'launchbox-storage.ts');
  assert.ok(
    imports(storage).every(
      (reference) => !/repository|writer|downloader|reader|parser|catalogue-manager/.test(reference)
    )
  );
  assert.ok(imports(storage).includes('./launchbox-catalogue-file'));
  assert.ok(imports(writer).includes('./launchbox-catalogue-file'));
  assert.ok(imports(writer).includes('./launchbox-normalization'));
  assert.ok(imports(repository).includes('./launchbox-storage'));
  assert.ok(
    imports(repository).every(
      (reference) => !/writer|downloader|reader|parser|catalogue-manager/.test(reference)
    )
  );
  assert.ok(
    imports(writer).every(
      (reference) => !/repository|storage|search|downloader|reader|parser|catalogue-manager/.test(reference)
    )
  );
  assert.ok(
    imports(path.join(root, 'launchbox.ts')).every(
      (reference) => !/components\/sqlite|^node:fs/.test(reference)
    )
  );
  const source = ts.createSourceFile(
    repository,
    readFileSync(repository, 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
  const declaration = source.statements.find(ts.isClassDeclaration);
  assert.ok(declaration);
  assert.deepEqual(
    declaration.members
      .filter(ts.isMethodDeclaration)
      .filter((method) => method.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.PublicKeyword))
      .map((method) => method.name.getText(source)),
    ['search', 'getGame']
  );
});

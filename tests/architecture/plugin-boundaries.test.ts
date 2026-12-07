import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const pluginsRoot = path.join(mainRoot, 'plugins');
const packages = ['launchbox', 'libretro', 'retropie'].map((name) =>
  path.join(pluginsRoot, 'implementations', name)
);
const composition = path.join(mainRoot, 'desktop', 'composition.ts');
const configurations = path.join(mainRoot, 'desktop', 'builtin-configurations.ts');
const launchBoxRepository = path.join(mainRoot, 'database', 'repositories', 'launchbox.ts');

test('shared.ts does not own or re-export plugin infrastructure', () => {
  const source = readFileSync(path.resolve(mainRoot, '../shared.ts'), 'utf8');
  assert.doesNotMatch(
    source,
    /\b(?:Plugin[A-Z]\w*|MetadataCatalogue[A-Z]\w*|metadataCatalogueActionIds|DesktopApi)\b/
  );
  assert.doesNotMatch(source, /\b(?:launchbox|libretro|retropie)\b/i);
  assert.doesNotMatch(
    source,
    /\b(?:listPlugins|listMetadataCatalogueProviders|downloadMetadataCatalogue|importMetadataCatalogue|cancelMetadataCatalogueUpdate|onMetadataCatalogueProgress|getPluginConfiguration|savePluginConfiguration|resetPluginConfiguration)\b/
  );
  const imports = ts.preProcessFile(source, true, true).importedFiles;
  assert.ok(imports.every(({ fileName }) => !fileName.split('/').includes('plugins')));
  assert.doesNotMatch(
    source,
    /\b(?:ExportOptions|ExportFile|ExportPlan|ExportReceipt|isExportFolderMapping)\b/
  );
  assert.equal(existsSync(path.join(mainRoot, 'export')), false);
});

test('plugin contracts are separate from implementation packages', () => {
  const sourceRoot = path.dirname(mainRoot);
  const contractsRoot = path.join(sourceRoot, 'contracts', 'plugins');
  assert.equal(existsSync(path.join(sourceRoot, 'plugins')), false);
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
    } else if (
      ['configuration.ts', 'metadata-catalogue.ts', 'artwork.ts', 'export.ts'].includes(path.basename(file))
    ) {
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
  const defaults = readFileSync(path.join(pluginsRoot, 'defaults.ts'), 'utf8');
  assert.deepEqual(ts.preProcessFile(defaults, true, true).importedFiles, []);
});

function inside(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return (
    relative === '' ||
    (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))
  );
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : entry.name.endsWith('.ts') ? [file] : [];
  });
}

test('built-in configuration construction belongs to the desktop composition layer', () => {
  assert.ok(existsSync(configurations));
  assert.equal(existsSync(path.join(pluginsRoot, 'builtin-configurations.ts')), false);
});

test('concrete plugins are isolated and reached only through public entry points', () => {
  for (const directory of packages) {
    assert.ok(existsSync(path.join(directory, 'index.ts')));
  }
  for (const former of ['metadata/launchbox', 'metadata/libretro', 'export/retropie']) {
    assert.equal(existsSync(path.join(mainRoot, former)), false);
  }
  const violations: string[] = [];
  for (const file of sourceFiles(mainRoot)) {
    const references = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles;
    for (const { fileName: reference } of references) {
      if (!reference.startsWith('.')) {
        continue;
      }
      const target = path.resolve(path.dirname(file), reference);
      const plugin = packages.find((directory) => inside(directory, target));
      if (!plugin || inside(plugin, file)) {
        continue;
      }
      const allowed =
        file === composition ||
        file === configurations ||
        (file === launchBoxRepository && plugin === packages[0]);
      // Configuration definitions can be loaded without initializing provider modules.
      const configurationEntry =
        file === configurations && target === path.join(plugin, `${path.basename(plugin)}-configuration`);
      if (!allowed || (target !== plugin && !configurationEntry)) {
        violations.push(`${path.relative(mainRoot, file)}: ${reference}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('plugin, component, ROM strategy and settings modules do not mix classes and standalone functions', () => {
  const violations: string[] = [];
  const files = [
    ...sourceFiles(pluginsRoot),
    ...sourceFiles(path.join(mainRoot, 'components')),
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
    ts
      .preProcessFile(readFileSync(file, 'utf8'), true, true)
      .importedFiles.filter(({ fileName }) => {
        const target = path.resolve(path.dirname(file), fileName);
        return inside(implementations, target) || inside(exportRoot, target);
      })
      .map(({ fileName }) => `${path.relative(mainRoot, file)}: ${fileName}`)
  );
  assert.deepEqual(violations, []);
});

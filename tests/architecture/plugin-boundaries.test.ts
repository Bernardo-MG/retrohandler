import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const pluginsRoot = path.join(mainRoot, 'plugins');
const packages = ['launchbox', 'libretro', 'retropie'].map((name) => path.join(pluginsRoot, name));
const composition = path.join(mainRoot, 'desktop', 'composition.ts');
const configurations = path.join(pluginsRoot, 'builtin-configurations.ts');
const launchBoxRepository = path.join(mainRoot, 'database', 'repositories', 'launchbox.ts');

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
      if (!allowed || target !== plugin) {
        violations.push(`${path.relative(mainRoot, file)}: ${reference}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('plugin source files contain at most one class', () => {
  const violations: string[] = [];
  for (const file of sourceFiles(pluginsRoot)) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    let classes = 0;
    function visit(node: ts.Node): void {
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
        classes++;
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (classes > 1) {
      violations.push(path.relative(mainRoot, file));
    }
  }
  assert.deepEqual(violations, []);
});

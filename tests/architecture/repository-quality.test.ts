import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';
import { withTestDirectory } from '../helpers/test-directory';

const root = path.resolve(__dirname, '../../..');
const compilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Node10,
  resolveJsonModule: true,
  jsx: ts.JsxEmit.ReactJSX,
  isolatedModules: true
};

function runtimeCycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  const visited = new Set<string>();
  const active = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function visit(file: string): void {
    if (active.has(file)) {
      cycles.push([...stack.slice(stack.indexOf(file)), file]);
    } else if (!visited.has(file)) {
      visited.add(file);
      active.add(file);
      stack.push(file);
      for (const dependency of graph.get(file) ?? []) {
        visit(dependency);
      }
      stack.pop();
      active.delete(file);
    }
  }

  for (const file of graph.keys()) {
    visit(file);
  }
  return cycles;
}

function inspectModules(directory: string): string[] {
  const files = sourceFiles(directory).sort();
  const graph = new Map<string, string[]>();
  const violations: string[] = [];
  const canonical = (file: string): string => {
    const resolved = path.resolve(file);
    return ts.sys.useCaseSensitiveFileNames ? resolved : resolved.toLowerCase();
  };
  const modules = new Map(files.map((file) => [canonical(file), file]));

  for (const file of files) {
    const contents = readFileSync(file, 'utf8');
    const dependencies = new Map<string, string>();
    const name = path.relative(directory, file);
    for (const reference of imports(file, contents)) {
      if (reference.startsWith('.')) {
        const resolved = ts.resolveModuleName(reference, file, compilerOptions, ts.sys).resolvedModule;
        if (resolved) {
          const target = modules.get(canonical(resolved.resolvedFileName));
          if (target && !target.endsWith('.d.ts')) {
            dependencies.set(reference, target);
          }
        } else if (
          !statSync(path.resolve(path.dirname(file), reference), { throwIfNoEntry: false })?.isFile()
        ) {
          // Direct assets such as stylesheets do not need a TypeScript module declaration here.
          violations.push(`${name}: missing ${reference}`);
        }
      }
    }

    if (!file.endsWith('.d.ts')) {
      // Inspect emitted imports so references used only as types cannot create runtime cycles.
      const { outputText, diagnostics } = ts.transpileModule(contents, {
        fileName: file,
        compilerOptions: {
          ...compilerOptions,
          module:
            inside(path.join(directory, 'main'), file) || inside(path.join(directory, 'preload'), file)
              ? ts.ModuleKind.CommonJS
              : ts.ModuleKind.ESNext
        },
        reportDiagnostics: true
      });
      for (const diagnostic of diagnostics ?? []) {
        if (diagnostic.category === ts.DiagnosticCategory.Error) {
          violations.push(`${name}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`);
        }
      }
      const runtime = imports(file.replace(/\.tsx?$/, '.js'), outputText);
      graph.set(
        file,
        runtime.flatMap((reference) => {
          const target = dependencies.get(reference);
          return target ? [target] : [];
        })
      );
    }
  }

  for (const cycle of runtimeCycles(graph)) {
    const names = cycle.map((file) => path.relative(directory, file));
    violations.push(`Runtime dependency cycle: ${names.join(' -> ')}`);
  }
  return violations;
}

function prohibitedControlFlow(file: string, contents: string): string[] {
  const tree = ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true);
  const lines: string[] = [];
  function visit(node: ts.Node): void {
    if (ts.isContinueStatement(node)) {
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
      lines.push(`${path.relative(root, file)}:${line + 1}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return lines;
}

test('application modules parse, resolve relative dependencies and have no runtime import cycles', () => {
  assert.deepEqual(inspectModules(path.join(root, 'src')), []);
});

test('dependency inspection distinguishes type references from runtime cycles', async () =>
  withTestDirectory('rh-dependency-', async (directory) => {
    const first = path.join(directory, 'first.ts');
    const second = path.join(directory, 'second.ts');
    await writeFile(
      first,
      "import type { Second } from './second';\nexport const first = 1;\nexport type First = Second;\n"
    );
    await writeFile(
      second,
      "import { first } from './first';\nexport type Second = number;\nexport const second = first;\n"
    );
    assert.deepEqual(inspectModules(directory), []);

    await writeFile(first, "export { second } from './second';\nexport const first = 1;\n");
    assert.deepEqual(inspectModules(directory), [
      'Runtime dependency cycle: first.ts -> second.ts -> first.ts'
    ]);
  }));

test('dependency inspection rejects unresolved imports but accepts direct assets', async () =>
  withTestDirectory('rh-dependency-', async (directory) => {
    await mkdir(path.join(directory, 'missing'));
    await writeFile(path.join(directory, 'view.css'), '');
    await writeFile(path.join(directory, 'entry.ts'), "import './view.css';\nimport './missing';\n");
    assert.deepEqual(inspectModules(directory), ['entry.ts: missing ./missing']);
  }));

test('application code, tests and build scripts avoid continue statements', () => {
  const extensions = /\.(?:[cm]?[jt]s|[jt]sx)$/;
  const files = [
    ...['src', 'tests', 'scripts'].flatMap((name) => sourceFiles(path.join(root, name), extensions)),
    path.join(root, 'vite.config.ts'),
    path.join(root, 'eslint.config.cjs')
  ];
  assert.deepEqual(
    files.flatMap((file) => prohibitedControlFlow(file, readFileSync(file, 'utf8'))),
    []
  );
});

test('control-flow inspection recognizes statements, not comments or strings', () => {
  const file = path.join(root, 'example.ts');
  assert.deepEqual(prohibitedControlFlow(file, "// continue\nconst word = 'continue';"), []);
  assert.deepEqual(prohibitedControlFlow(file, 'for (;;) {\n  continue;\n}'), ['example.ts:2']);
});

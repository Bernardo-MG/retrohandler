import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src/renderer');
const api = path.join(root, 'api', 'desktop-api.ts');
const sharedModules = new Set([
  path.resolve(root, '../contracts/dat-browse'),
  path.resolve(root, '../domain/model/dat-catalogue'),
  path.resolve(root, '../contracts/plugins/plugin-info'),
  path.resolve(root, '../contracts/systems'),
  path.resolve(root, '../contracts/settings/storage'),
  path.resolve(root, '../contracts/desktop-api'),
  path.resolve(root, '../contracts/registry-identity'),
  path.resolve(root, '../domain/model/system-identity'),
  path.resolve(root, '../contracts/library/library'),
  path.resolve(root, '../domain/model/rom-entry-point'),
  path.resolve(root, '../domain/model/rom-disk'),
  path.resolve(root, '../contracts/library/library-api'),
  path.resolve(root, '../contracts/library/library-browse'),
  path.resolve(root, '../contracts/metadata/rom-metadata'),
  path.resolve(root, '../contracts/identification'),
  path.resolve(root, '../contracts/settings/settings'),
  path.resolve(root, '../contracts/plugins/export'),
  path.resolve(root, '../contracts/plugins/metadata'),
  path.resolve(root, '../contracts/plugins/artwork'),
  path.resolve(root, '../contracts/plugins/configuration'),
  path.resolve(root, '../contracts/plugins/metadata-catalogue'),
  path.resolve(root, '../contracts/settings/default-settings')
]);

function source(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

function visit(node: ts.Node, inspect: (node: ts.Node) => void): void {
  inspect(node);
  node.forEachChild((child) => visit(child, inspect));
}

function referenceName(file: string, detail: string): string {
  return `${path.relative(root, file)}: ${detail}`;
}

test('renderer code reaches the preload bridge only through the dedicated API module', () => {
  const violations: string[] = [];
  for (const file of sourceFiles(root)) {
    if (
      file !== api &&
      !file.endsWith('.d.ts') &&
      /\bwindow\s*(?:\.\s*retrohandler|\[\s*['"]retrohandler['"]\s*\])/.test(readFileSync(file, 'utf8'))
    ) {
      violations.push(referenceName(file, 'direct preload access'));
    }
    for (const reference of imports(file)) {
      if (/^(?:electron|better-sqlite3|sqlite3|node:|fs(?:\/|$))/.test(reference)) {
        violations.push(referenceName(file, reference));
      }
      if (reference.startsWith('.')) {
        const target = path.resolve(path.dirname(file), reference);
        if (!inside(root, target) && !sharedModules.has(target)) {
          violations.push(referenceName(file, reference));
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('JSX contains presentation and named action bindings, not state, effects or async workflows', () => {
  const forbiddenHooks = new Set([
    'useState',
    'useEffect',
    'useLayoutEffect',
    'useReducer',
    'useRef',
    'useMemo',
    'useCallback',
    'useSyncExternalStore'
  ]);
  const violations: string[] = [];
  for (const file of sourceFiles(root).filter((file) => file.endsWith('.tsx'))) {
    const tree = source(file);
    for (const reference of imports(file)) {
      if (reference.startsWith('.') && path.resolve(path.dirname(file), reference) === api.slice(0, -3)) {
        violations.push(referenceName(file, 'API import in a view'));
      }
    }
    visit(tree, (node) => {
      if (ts.isCallExpression(node)) {
        const name = ts.isIdentifier(node.expression)
          ? node.expression.text
          : ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text
            : '';
        if (forbiddenHooks.has(name)) violations.push(referenceName(file, name));
      }
      if (ts.isAwaitExpression(node) || ts.isTryStatement(node) || node.kind === ts.SyntaxKind.AsyncKeyword) {
        violations.push(referenceName(file, 'asynchronous workflow in JSX'));
      }
      if (
        ts.isJsxAttribute(node) &&
        /^on[A-Z]/.test(node.name.getText(tree)) &&
        node.initializer &&
        ts.isJsxExpression(node.initializer)
      ) {
        const expression = node.initializer.expression;
        if (
          expression &&
          (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)) &&
          ts.isBlock(expression.body)
        ) {
          violations.push(referenceName(file, `block event handler ${node.name.getText(tree)}`));
        }
      }
    });
  }
  assert.deepEqual(violations, []);
});

test('controllers and models do not import view components or CSS', () => {
  const violations = sourceFiles(root)
    .filter((file) => !file.endsWith('.tsx'))
    .flatMap((file) =>
      imports(file)
        .filter((reference) => {
          if (reference.endsWith('.css') || reference.endsWith('.tsx')) return true;
          if (!reference.startsWith('.')) return false;
          const target = path.resolve(path.dirname(file), reference);
          return existsSync(`${target}.tsx`) || existsSync(path.join(target, 'index.tsx'));
        })
        .map((reference) => referenceName(file, reference))
    );
  assert.deepEqual(violations, []);
});

test('framework-independent controllers cannot reach React, Electron, DOM globals or the preload adapter', () => {
  const files = sourceFiles(root);
  const workflows = ['library-job', 'library-selection', 'provider-search'].map((name) =>
    path.join(root, 'library', `${name}.ts`)
  );
  for (const workflow of workflows) {
    assert.ok(files.includes(workflow), `Missing independent workflow: ${workflow}`);
  }
  const controllers = files.filter(
    (file) => /(?:[A-Z][A-Za-z]*Controller|controller-state)\.ts$/.test(file) || workflows.includes(file)
  );
  const violations: string[] = [];
  const visited = new Set<string>();
  function inspect(file: string): void {
    if (visited.has(file)) return;
    visited.add(file);
    if (/\b(?:window|document)\s*\./.test(readFileSync(file, 'utf8')))
      violations.push(referenceName(file, 'DOM access'));
    for (const reference of imports(file)) {
      if (!reference.startsWith('.')) {
        violations.push(referenceName(file, `external dependency ${reference}`));
      } else {
        const target = path.resolve(path.dirname(file), reference);
        if (!sharedModules.has(target)) {
          if (
            !inside(root, target) ||
            target === api.slice(0, -3) ||
            /(?:^|[/\\])use[A-Z]/.test(target) ||
            !existsSync(`${target}.ts`)
          ) {
            violations.push(referenceName(file, `integration dependency ${reference}`));
          } else {
            inspect(`${target}.ts`);
          }
        }
      }
    }
  }
  controllers.forEach(inspect);
  assert.deepEqual(violations, []);
});

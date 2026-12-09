import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { imports, sourceFiles } from '../helpers/source-inspection';
import { channels } from '../../src/ipc-channels';

const sourceRoot = path.resolve(__dirname, '../../../src');
const preloadRoot = path.join(sourceRoot, 'preload');
const entry = path.join(preloadRoot, 'preload.ts');

test('preload modules depend only on shared contracts and other preload modules', () => {
  const allowed = [
    path.join(sourceRoot, 'shared'),
    path.join(sourceRoot, 'ipc-channels'),
    path.join(sourceRoot, 'desktop-api'),
    path.join(sourceRoot, 'contracts', 'plugins', 'configuration'),
    path.join(sourceRoot, 'contracts', 'plugins', 'export')
  ];
  for (const file of sourceFiles(preloadRoot)) {
    for (const reference of imports(file)) {
      if (reference !== 'electron' || file !== entry) {
        assert.ok(reference.startsWith('.'), `${file}: unexpected external dependency ${reference}`);
        const target = path.resolve(path.dirname(file), reference);
        assert.ok(
          allowed.includes(target) || target.startsWith(`${preloadRoot}${path.sep}`),
          `${file}: unexpected dependency ${reference}`
        );
      }
    }
  }
});

test('every desktop channel is registered exactly once by the backend using the shared definitions', () => {
  const mainRoot = path.join(sourceRoot, 'main');
  const files = [
    ...sourceFiles(path.join(mainRoot, 'ipc')).filter((file) => file.endsWith('-ipc.ts')),
    path.join(mainRoot, 'settings', 'settings-ipc.ts')
  ];
  const registered: string[] = [];
  for (const file of files) {
    const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(tree);
        const index = name === 'ipcMain.handle' ? 0 : name === 'sendProgress' ? 1 : -1;
        if (index >= 0) {
          const argument = node.arguments[index];
          assert.ok(
            argument &&
              ts.isPropertyAccessExpression(argument) &&
              argument.expression.getText(tree) === 'channels',
            `${file}: use a shared channel definition`
          );
          registered.push(argument.name.text);
        }
      }
      node.forEachChild(visit);
    }
    visit(tree);
  }
  assert.deepEqual(registered.sort(), Object.keys(channels).sort());
  assert.equal(new Set(Object.values(channels)).size, Object.keys(channels).length);
});

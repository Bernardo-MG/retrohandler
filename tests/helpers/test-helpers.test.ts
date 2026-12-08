import assert from 'node:assert/strict';
import { mkdir, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { imports, inside, sourceFiles } from './source-inspection';
import { withTestDirectory } from './test-directory';

test('test directories are canonical and removed after successful callbacks', async () => {
  const root = await withTestDirectory('rh-fixture-', async (folder) => {
    assert.equal(folder, await realpath(folder));
    await writeFile(path.join(folder, 'data'), 'content');
    return folder;
  });
  await assert.rejects(stat(root), { code: 'ENOENT' });
});

test('test directories are removed even when setup or assertions fail', async () => {
  let root = '';
  const failure = new Error('fixture failure');
  await assert.rejects(
    withTestDirectory('rh-fixture-', async (folder) => {
      root = folder;
      await mkdir(path.join(folder, 'partial-setup'));
      throw failure;
    }),
    (error: unknown) => error === failure
  );
  assert.notEqual(root, '');
  await assert.rejects(stat(root), { code: 'ENOENT' });
});

test('source inspection includes nested TypeScript files and honors broader extension filters', async () =>
  withTestDirectory('rh-inspection-', async (root) => {
    const nested = path.join(root, 'nested');
    await mkdir(nested);
    const entry = path.join(root, 'entry.ts');
    const view = path.join(nested, 'view.tsx');
    const script = path.join(nested, 'script.cjs');
    await writeFile(entry, "import type { Model } from './model';\nexport { value } from './value';\n");
    await writeFile(view, '');
    await writeFile(script, '');
    await writeFile(path.join(root, 'ignored.txt'), '');
    assert.deepEqual(sourceFiles(root).sort(), [entry, view].sort());
    assert.deepEqual(sourceFiles(root, /\.(?:[cm]?[jt]s|[jt]sx)$/).sort(), [entry, script, view].sort());
    assert.deepEqual(imports(entry), ['./model', './value']);
    assert.equal(inside(root, root), true);
    assert.equal(inside(root, view), true);
    assert.equal(inside(nested, entry), false);
    assert.equal(inside(root, `${root}-sibling`), false);
  }));

test('module reference inspection recognizes type, runtime and re-export dependencies', () => {
  const source = `
    import type { Model } from './model';
    export { value } from './value';
    import Other = require('./other');
    type Result = import('./result').Result;
    const lazy = import('./lazy');
    const native = require('./native');
    const record = registry.require('not-a-module');
  `;
  assert.deepEqual(imports('entry.ts', source), [
    './model',
    './value',
    './other',
    './result',
    './lazy',
    './native'
  ]);
});

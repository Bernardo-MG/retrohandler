import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src/domain');

test('domain models and rules have no dependencies outside the domain', () => {
  const files = sourceFiles(root);
  assert.ok(files.includes(path.join(root, 'collection.ts')));
  assert.ok(files.includes(path.join(root, 'metadata.ts')));
  assert.ok(files.includes(path.join(root, 'identification.ts')));
  const violations = files.flatMap((file) =>
    imports(file)
      .filter(
        (reference) => !reference.startsWith('.') || !inside(root, path.resolve(path.dirname(file), reference))
      )
      .map((reference) => `${path.relative(root, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('collection persistence adapters implement domain repository ports directly', () => {
  const repositories = path.resolve(root, '../main/database/repositories');
  for (const name of ['collection', 'collection-artwork', 'collection-metadata', 'collection-identification']) {
    const file = path.join(repositories, `${name}.ts`);
    assert.ok(imports(file).includes('../../../domain/repositories'), name);
  }
});

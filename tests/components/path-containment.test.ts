import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { childOf } from '../../src/main/components/filesystem/paths';

test('containment rejects equal paths, siblings and parent traversal', () => {
  const root = path.resolve('root');
  const child = path.join(root, 'child');
  assert.equal(childOf(root, child), true);
  assert.equal(childOf(root, root), false);
  assert.equal(childOf(root, `${root}-other`), false);
  assert.equal(childOf(root, path.resolve(root, '..')), false);
});

test('containment accepts filesystem roots and normalizes nested paths', () => {
  const root = path.parse(path.resolve('root')).root;
  assert.equal(childOf(root, path.join(root, 'child')), true);
  assert.equal(childOf(root, root), false);
  const folder = path.join(root, 'parent');
  assert.equal(childOf(folder, path.join(folder, 'nested', '..', 'file')), true);
  assert.equal(childOf(folder, path.join(folder, '..', 'file')), false);
});

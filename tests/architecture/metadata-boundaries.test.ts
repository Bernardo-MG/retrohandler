import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { imports } from '../helpers/source-inspection';

test('metadata IPC does not depend on concrete metadata providers', () => {
  const file = path.resolve(__dirname, '../../../src/main/metadata/metadata-ipc.ts');
  assert.deepEqual(
    imports(file).filter((reference) => /(?:launchbox|libretro)\//.test(reference)),
    []
  );
});

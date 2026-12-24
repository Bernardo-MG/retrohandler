import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { imports } from '../helpers/source-inspection';

test('metadata IPC does not depend on concrete metadata providers', () => {
  const file = path.resolve(__dirname, '../../../src/main/ipc/metadata-ipc.ts');
  assert.deepEqual(
    imports(file).filter((reference) => /(?:launchbox|libretro)\//.test(reference)),
    []
  );
});

test('metadata providers do not use obsolete game metadata input', () => {
  const root = path.resolve(__dirname, '../../../src');
  const providers = readFileSync(path.join(root, 'main/plugins/capabilities/metadata-provider.ts'), 'utf8');
  assert.doesNotMatch(providers, /\bGameMetadataInput\b/);
});

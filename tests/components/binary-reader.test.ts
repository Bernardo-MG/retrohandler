import assert from 'node:assert/strict';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readAtMost, readExactly } from '../../src/main/components/filesystem/binary-reader';

test('bounded binary reads respect offsets and distinguish exact reads from partial reads', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-binary-reader-'));
  try {
    const filename = path.join(root, 'data');
    await writeFile(filename, 'abcdef');
    const handle = await open(filename, 'r');
    try {
      assert.deepEqual(await readExactly(handle, 3, 2, 'Truncated'), Buffer.from('cde'));
      assert.deepEqual(await readExactly(handle, 0, 6, 'Truncated'), Buffer.alloc(0));
      await assert.rejects(readExactly(handle, 4, 4, 'Truncated'), /Truncated/);
      assert.deepEqual(await readAtMost(handle, 3, 2), Buffer.from('cde'));
      assert.deepEqual(await readAtMost(handle, 4, 4), Buffer.from('ef'));
      assert.deepEqual(await readAtMost(handle, 4, 6), Buffer.alloc(0));
      assert.deepEqual(await readAtMost(handle, 0, 0), Buffer.alloc(0));
    } finally {
      await handle.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

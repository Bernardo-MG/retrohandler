import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DirectoryWalker } from '../../src/main/components/filesystem/directory-walker';

async function fixture(run: (root: string) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-walker-')));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('walker skips hidden children and reports depth limits and completed directories', async () =>
  fixture(async (root) => {
    const child = path.join(root, 'child');
    const deep = path.join(child, 'deep');
    await mkdir(deep, { recursive: true });
    await mkdir(path.join(root, '.hidden'));
    await writeFile(path.join(child, 'game.nes'), 'rom');
    const visited: string[] = [];
    const finished: string[] = [];
    const warnings: string[] = [];
    for await (const listing of new DirectoryWalker(1).walk(root, {
      onWarning: (directory) => warnings.push(directory),
      onDirectoryFinished: (directory) => finished.push(directory)
    })) {
      visited.push(listing.directory);
      if (listing.directory === child) {
        assert.deepEqual(listing.files, [path.join(child, 'game.nes')]);
      }
    }
    assert.deepEqual(visited, [root, child]);
    assert.deepEqual(finished, visited);
    assert.deepEqual(warnings, [deep]);
  }));

test('walker checks cancellation before scheduling children after a yielded listing', async () =>
  fixture(async (root) => {
    await mkdir(path.join(root, 'child'));
    const controller = new AbortController();
    const walk = new DirectoryWalker(1).walk(root, { signal: controller.signal });
    assert.equal((await walk.next()).value?.directory, root);
    controller.abort();
    await assert.rejects(walk.next(), { name: 'AbortError' });
  }));

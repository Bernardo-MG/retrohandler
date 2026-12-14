import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { DirectoryWalker } from '../../src/main/components/filesystem/directory-walker';

test('walker skips hidden children and reports depth limits and completed directories', async () =>
  withTestDirectory('rh-walker-', async (root) => {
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
  withTestDirectory('rh-walker-', async (root) => {
    await mkdir(path.join(root, 'child'));
    const controller = new AbortController();
    const walk = new DirectoryWalker(1).walk(root, { signal: controller.signal });
    assert.equal((await walk.next()).value?.directory, root);
    controller.abort();
    await assert.rejects(walk.next(), { name: 'AbortError' });
  }));

test('walker rejects an exhausted traversal budget even in a child directory', async () =>
  withTestDirectory('rh-walker-', async (root) => {
    const child = path.join(root, 'child');
    await mkdir(child);
    await writeFile(path.join(child, 'ignored.txt'), 'ignored');
    const warnings: string[] = [];
    const walk = new DirectoryWalker(1, 1).walk(root, {
      onWarning: (directory) => warnings.push(directory)
    });
    assert.equal((await walk.next()).value?.directory, root);
    await assert.rejects(walk.next(), /Scan traversal limit/);
    assert.deepEqual(warnings, []);
  }));

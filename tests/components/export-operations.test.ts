import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';

async function fixture(run: (root: string, destination: string) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-export-destination-')));
  try {
    await run(root, path.join(root, 'destination'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('destination validation rejects protected roots and resolves paths without creating directories', async () =>
  fixture(async (root, destination) => {
    const scope = new FileDestination(path.join(destination, '.'));
    assert.equal(scope.root, destination);
    assert.equal(await scope.readFile('assets/a.bin', 100), null);
    assert.equal(scope.relativePathOf(path.join(destination, 'assets', 'a.bin')), 'assets/a.bin');
    await assert.rejects(scope.readFile('../escape.bin', 100), /Invalid export destination path/);
    assert.throws(
      () => scope.relativePathOf(path.join(root, 'outside.bin')),
      /Invalid export destination path/
    );
    assert.throws(() => new FileDestination('relative'), /absolute destination/);
    await scope.validateAgainst([path.join(root, 'source')]);
    await scope.validateWritable('assets/a.bin');
    await assert.rejects(scope.validateAgainst([root]), /overlaps/);
    await assert.rejects(scope.validateAgainst([path.join(destination, 'collection')]), /overlaps/);
    await assert.rejects(readdir(destination));
  }));

test(
  'destination writes reject redirected parent directories',
  { skip: process.platform === 'win32' },
  async () =>
    fixture(async (root, destination) => {
      const scope = new FileDestination(destination);
      const outside = path.join(root, 'outside');
      await mkdir(outside);
      await mkdir(destination);
      await symlink(outside, path.join(destination, 'assets'), 'dir');
      await assert.rejects(scope.readFile('assets/data.json', 100), /redirected/);
      await assert.rejects(scope.ensureParentDirectory('assets/data.json'), /redirected/);
      await assert.rejects(scope.validateWritable('assets/data.json'), /redirected/);
      assert.deepEqual(await readdir(outside), []);
    })
);

test('portable destination policy rejects invalid segments during reads and writes', async () =>
  fixture(async (_, destination) => {
    const scope = new FileDestination(destination);
    for (const invalid of [
      'con/a.bin',
      'assets/PRN.txt',
      'aux',
      'NUL',
      'com1.bin',
      'LPT9',
      'a./b',
      'a?/b',
      'a//b',
      './a',
      'a/../b',
      '/a',
      'a\\b',
      'CON .txt',
      'COM¹.txt',
      'CONIN$'
    ]) {
      await assert.rejects(scope.readFile(invalid, 100), /Invalid export destination path/);
      await assert.rejects(scope.ensureParentDirectory(invalid), /Invalid export destination path/);
      await assert.rejects(scope.validateWritable(invalid), /Invalid export destination path/);
    }
    await assert.rejects(scope.ensureParentDirectory('NUL.txt'), /Invalid export destination path/);
    await assert.rejects(readdir(destination));
  }));

test('write preparation rejects a file occupying a required directory', async () =>
  fixture(async (_, destination) => {
    const scope = new FileDestination(destination);
    await mkdir(destination);
    await writeFile(path.join(destination, 'assets'), 'not a directory');
    await assert.rejects(scope.validateWritable('assets/data.json'), /not a directory/);
    assert.deepEqual(await readdir(destination), ['assets']);
  }));

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, realpath, rm, symlink } from 'node:fs/promises';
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
    assert.equal(await scope.assertSafeParent('assets/a.bin'), path.join(destination, 'assets', 'a.bin'));
    assert.equal(scope.relativePathOf(path.join(destination, 'assets', 'a.bin')), 'assets/a.bin');
    await assert.rejects(scope.assertSafeParent('../escape.bin'), /Invalid export destination path/);
    assert.throws(
      () => scope.relativePathOf(path.join(root, 'outside.bin')),
      /Invalid export destination path/
    );
    assert.throws(() => new FileDestination('relative'), /absolute destination/);
    await scope.validateAgainst([path.join(root, 'source')]);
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
      await assert.rejects(scope.ensureParentDirectory('assets/data.json'), /redirected/);
      assert.deepEqual(await readdir(outside), []);
    })
);

test('portable destination policy rejects invalid segments and owns case-insensitive collision keys', async () =>
  fixture(async (_, destination) => {
    const scope = new FileDestination(destination);
    assert.equal(scope.collisionKey('roms/nes/Game.zip'), scope.collisionKey('ROMS/NES/game.ZIP'));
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
      assert.equal(scope.supportsRelativePath(invalid), false);
      await assert.rejects(scope.assertSafeParent(invalid), /Invalid export destination path/);
    }
    await assert.rejects(scope.ensureParentDirectory('NUL.txt'), /Invalid export destination path/);
    await assert.rejects(readdir(destination));
  }));

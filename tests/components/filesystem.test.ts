import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { withTemporaryDirectory } from '../../src/main/components/filesystem/temporary-directory';
import {
  readRegular,
  statIfExists,
  statIfExistsSync
} from '../../src/main/components/filesystem/file-reader';
import { FileWriter } from '../../src/main/components/filesystem/file-writer';
import {
  assertSafeDirectory,
  ensureSafeDirectory,
  resolveSafeDirectory,
  resolveSafeDirectorySync
} from '../../src/main/components/filesystem/paths';

const writer = new FileWriter('test');

test('directory resolution accepts temporary aliases and missing descendants', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-filesystem-alias-'));
  try {
    const canonical = await realpath(root);
    assert.equal(await resolveSafeDirectory(root), canonical);
    assert.equal(resolveSafeDirectorySync(root), canonical);
    assert.equal(await resolveSafeDirectory(path.join(root, 'missing')), path.join(canonical, 'missing'));
    assert.equal(resolveSafeDirectorySync(path.join(root, 'missing')), path.join(canonical, 'missing'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('directory resolution rejects junctions and symbolic links in ancestors', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const link = path.join(root, 'redirect');
    await symlink(root, link, process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(resolveSafeDirectory(path.join(link, 'missing')), /redirected/);
    assert.throws(() => resolveSafeDirectorySync(path.join(link, 'missing')), /redirected/);
  }));

test('safe directories allow missing ancestors and reject file ancestors', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const nested = path.join(root, 'missing', 'nested');
    await assertSafeDirectory(nested);
    await ensureSafeDirectory(nested);
    assert.ok((await statIfExists(nested))?.isDirectory());
    const file = path.join(root, 'file');
    await writeFile(file, 'data');
    await assert.rejects(assertSafeDirectory(path.join(file, 'child')), /ENOTDIR|not a directory/);
  }));

test('bounded file reads distinguish absent, empty, oversized and nonregular files', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'file');
    assert.equal(await statIfExists(file), null);
    assert.equal(statIfExistsSync(file), null);
    assert.equal(await readRegular(file, 10), null);
    await writeFile(file, '');
    assert.deepEqual(await readRegular(file, 0), Buffer.alloc(0));
    await writeFile(file, 'data');
    assert.deepEqual(await readRegular(file, 4), Buffer.from('data'));
    await assert.rejects(readRegular(file, 3), /Unsafe or oversized/);
    await assert.rejects(readRegular(root, 10), /Unsafe or oversized/);
    await assert.rejects(statIfExists(path.join(file, 'child')), /ENOTDIR/);
    assert.throws(() => statIfExistsSync(path.join(file, 'child')), /ENOTDIR/);
  }));

test(
  'linked files and redirected directories are refused',
  { skip: process.platform === 'win32' },
  async () =>
    withTestDirectory('rh-filesystem-', async (root) => {
      const file = path.join(root, 'file');
      const link = path.join(root, 'link');
      await writeFile(file, 'original');
      await symlink(file, link);
      await assert.rejects(readRegular(link, 100), /Unsafe or oversized/);
      const directory = path.join(root, 'redirect');
      await symlink(root, directory, 'dir');
      await assert.rejects(ensureSafeDirectory(path.join(directory, 'child')), /redirected/);
    })
);

test('exclusive writes never overwrite or delete existing files', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'file');
    await writer.createExclusive(file, Buffer.from('original'));
    await assert.rejects(writer.createExclusive(file, Buffer.from('replacement')), /EEXIST/);
    assert.equal(await readFile(file, 'utf8'), 'original');
  }));

test('replacement preserves the exact previous bytes in a reported backup', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'file');
    const before = Buffer.from([0, 1, 2, 255]);
    const after = Buffer.from('new');
    await writeFile(file, before);
    const backups: string[] = [];
    await writer.replaceWithBackup({
      targetPath: file,
      newContent: after,
      previousContent: before,
      maxBytes: 100,
      onBackup: (backup) => backups.push(backup)
    });
    assert.equal(backups.length, 1);
    assert.match(path.basename(backups[0]), /^file\.test-[a-f0-9-]+\.bak$/);
    assert.deepEqual(await readFile(backups[0]), before);
    assert.deepEqual(await readFile(file), after);
    assert.equal((await readdir(root)).filter((name) => name.endsWith('.tmp')).length, 0);
  }));

test('replacement rechecks the destination after backup and reports partial progress', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'file');
    const previous = Buffer.from('old');
    await writeFile(file, 'new'); // Same length but different content.
    const backups: string[] = [];
    await assert.rejects(
      writer.replaceWithBackup({
        targetPath: file,
        newContent: Buffer.from('replacement'),
        previousContent: previous,
        maxBytes: 100,
        onBackup: (backup) => backups.push(backup)
      }),
      /changed/
    );
    assert.equal(await readFile(file, 'utf8'), 'new');
    assert.equal(backups.length, 1);
    assert.deepEqual(await readFile(backups[0]), previous);
    assert.equal((await readdir(root)).filter((name) => name.endsWith('.tmp')).length, 0);
  }));

test('temporary directories are removed on success and failure', async () => {
  const folder = await withTemporaryDirectory('rh-temp-test-', async (directory) => {
    await writeFile(path.join(directory, 'content'), 'data');
    return directory;
  });
  assert.equal(await statIfExists(folder), null);
  let failedFolder = '';
  await assert.rejects(
    withTemporaryDirectory('rh-temp-test-', async (directory) => {
      failedFolder = directory;
      throw new Error('test failure');
    }),
    /test failure/
  );
  assert.equal(await statIfExists(failedFolder), null);
});

test('atomic synchronous writes create parents and replace bytes without temporary leftovers', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const directory = path.join(root, 'config');
    const file = path.join(directory, 'settings.json');
    FileWriter.writeAtomicSync(file, 'original');
    assert.equal(await readFile(file, 'utf8'), 'original');
    FileWriter.writeAtomicSync(file, Buffer.from([0, 255]));
    assert.deepEqual(await readFile(file), Buffer.from([0, 255]));
    assert.throws(() => FileWriter.writeAtomicSync(directory, 'invalid'), /not a regular file/);
    assert.deepEqual(await readdir(directory), ['settings.json']);
  }));

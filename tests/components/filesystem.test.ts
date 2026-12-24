import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { withTemporaryDirectory } from '../../src/main/components/filesystem/temporary-directory';
import {
  readRegular,
  readRegularSync,
  statIfExists,
  statIfExistsSync
} from '../../src/main/components/filesystem/file-reader';
import { FileWriter } from '../../src/main/components/filesystem/file-writer';
import { JsonConfigurationFile } from '../../src/main/components/filesystem/json-configuration-file';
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
    await FileWriter.createExclusive(file, Buffer.from('original'));
    await assert.rejects(FileWriter.createExclusive(file, Buffer.from('replacement')), /EEXIST/);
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

test('synchronous regular reads are bounded even when a file grows after it is opened', async (t) =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'config.json');
    const initial = '{}';
    await writeFile(file, initial);
    assert.deepEqual(readRegularSync(file, initial.length), Buffer.from(initial));
    assert.throws(() => readRegularSync(file, initial.length - 1), RangeError);
    const read = fs.readSync;
    const mock = t.mock.method(
      fs,
      'readSync',
      (fd: number, buffer: Buffer, offset: number, length: number, position: number) => {
        assert.ok(length <= initial.length + 1);
        fs.appendFileSync(file, ' '.repeat(64 * 1024));
        return read(fd, buffer, offset, length, position);
      }
    );
    try {
      assert.throws(() => new JsonConfigurationFile(file, 8).read(), /File changed/);
      assert.equal(mock.mock.callCount(), 1);
    } finally {
      mock.mock.restore();
    }
  }));

test('configuration access rejects redirected ancestors before reading or creating files', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const actual = path.join(root, 'actual');
    const nested = path.join(actual, 'nested');
    await mkdir(nested, { recursive: true });
    const original = path.join(nested, 'config.json');
    await writeFile(original, '{}');
    const link = path.join(root, 'redirect');
    await symlink(actual, link, process.platform === 'win32' ? 'junction' : 'dir');
    const configuration = new JsonConfigurationFile(path.join(link, 'nested', 'config.json'));
    assert.throws(() => configuration.read(), /redirected/);
    assert.throws(() => configuration.write({ changed: true }), /redirected/);
    assert.throws(
      () => new JsonConfigurationFile(path.join(link, 'missing', 'config.json')).write({}),
      /redirected/
    );
    assert.equal(await readFile(original, 'utf8'), '{}');
    assert.deepEqual(await readdir(actual), ['nested']);
  }));

test('replacement refuses a changed directory and preserves the new directory contents', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const folder = path.join(root, 'target');
    const moved = path.join(root, 'moved');
    await mkdir(folder);
    const file = path.join(folder, 'data');
    await writeFile(file, 'original');
    let temporary = '';
    let backup = '';
    await assert.rejects(
      writer.replaceWithBackup({
        targetPath: file,
        newContent: Buffer.from('new'),
        previousContent: Buffer.from('original'),
        maxBytes: 100,
        onBackup: (filename) => {
          backup = path.basename(filename);
          temporary = fs.readdirSync(folder).find((name) => name.endsWith('.tmp')) ?? '';
          assert.ok(temporary);
          fs.renameSync(folder, moved);
          fs.mkdirSync(folder);
          fs.writeFileSync(file, 'unrelated destination');
          fs.writeFileSync(path.join(folder, temporary), 'unrelated temporary file');
        }
      }),
      /directory changed/
    );
    assert.equal(await readFile(file, 'utf8'), 'unrelated destination');
    assert.equal(await readFile(path.join(folder, temporary), 'utf8'), 'unrelated temporary file');
    assert.equal(await readFile(path.join(moved, 'data'), 'utf8'), 'original');
    assert.equal(await readFile(path.join(moved, backup), 'utf8'), 'original');
  }));

test('replacement refuses to publish or unlink a substituted temporary file', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'data');
    await writeFile(file, 'old');
    let temporary = '';
    await assert.rejects(
      writer.replaceWithBackup({
        targetPath: file,
        newContent: Buffer.from('new'),
        previousContent: Buffer.from('old'),
        maxBytes: 100,
        onBackup: () => {
          temporary = fs.readdirSync(root).find((name) => name.endsWith('.tmp')) ?? '';
          assert.ok(temporary);
          fs.renameSync(path.join(root, temporary), path.join(root, 'original-temp'));
          fs.writeFileSync(path.join(root, temporary), 'unrelated');
        }
      }),
      /identity/
    );
    assert.equal(await readFile(file, 'utf8'), 'old');
    assert.equal(await readFile(path.join(root, temporary), 'utf8'), 'unrelated');
    assert.equal(await readFile(path.join(root, 'original-temp'), 'utf8'), 'new');
  }));

test('atomic asynchronous publication rejects a substituted file without deleting it', async (t) =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'data');
    const temporary = path.join(root, 'temporary');
    await writeFile(file, 'old');
    const create = FileWriter.createExclusive.bind(FileWriter);
    const mock = t.mock.method(FileWriter, 'createExclusive', async (filename: string, content: Buffer) => {
      const identity = await create(filename, content);
      await rename(filename, path.join(root, 'original-temp'));
      await writeFile(filename, 'unrelated');
      return identity;
    });
    try {
      await assert.rejects(FileWriter.writeAtomic(file, Buffer.from('new'), 'temporary'), /identity/);
      assert.equal(await readFile(file, 'utf8'), 'old');
      assert.equal(await readFile(temporary, 'utf8'), 'unrelated');
      assert.equal(await readFile(path.join(root, 'original-temp'), 'utf8'), 'new');
    } finally {
      mock.mock.restore();
    }
  }));

test('backed-up replacement refuses to overwrite a file if its backup was substituted', async () =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'data');
    const savedBackup = path.join(root, 'saved-backup');
    await writeFile(file, 'old');
    let backup = '';
    await assert.rejects(
      writer.replaceWithBackup({
        targetPath: file,
        newContent: Buffer.from('new'),
        previousContent: Buffer.from('old'),
        maxBytes: 100,
        onBackup: (filename) => {
          backup = filename;
          fs.renameSync(filename, savedBackup);
          fs.writeFileSync(filename, 'unrelated');
        }
      }),
      /identity/
    );
    assert.equal(await readFile(file, 'utf8'), 'old');
    assert.equal(await readFile(savedBackup, 'utf8'), 'old');
    assert.equal(await readFile(backup, 'utf8'), 'unrelated');
    assert.equal((await readdir(root)).filter((name) => name.endsWith('.tmp')).length, 0);
  }));

test('atomic asynchronous publication preserves a destination changed during creation', async (t) =>
  withTestDirectory('rh-filesystem-', async (root) => {
    const file = path.join(root, 'data');
    const temporary = path.join(root, 'temporary');
    const create = FileWriter.createExclusive.bind(FileWriter);
    for (const existing of [false, true]) {
      await rm(file, { force: true });
      if (existing) {
        await writeFile(file, 'old');
      }
      const mock = t.mock.method(FileWriter, 'createExclusive', async (filename: string, content: Buffer) => {
        const identity = await create(filename, content);
        await writeFile(file, 'concurrent update');
        return identity;
      });
      try {
        await assert.rejects(
          FileWriter.writeAtomic(file, Buffer.from('new'), 'temporary'),
          /changed before replacement/
        );
        assert.equal(await readFile(file, 'utf8'), 'concurrent update');
        assert.equal(statIfExistsSync(temporary), null);
      } finally {
        mock.mock.restore();
      }
    }
  }));

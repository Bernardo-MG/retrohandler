import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import { FileBatch } from '../../src/main/components/file-operations/file-batch';

async function fixture(run: (root: string, destination: string) => Promise<void>): Promise<void> {
  await withTestDirectory('rh-export-destination-', async (root) => {
    await run(root, path.join(root, 'destination'));
  });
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
    await assert.rejects(scope.validateAgainst([path.join(destination, 'source')]), /overlaps/);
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

test('file batches count retained snapshots, reuse unchanged files and back up changed files', async () =>
  fixture(async (_, destination) => {
    await mkdir(destination);
    const original = Buffer.from('old');
    const updated = Buffer.from('new');
    await writeFile(path.join(destination, 'unchanged'), original);
    await writeFile(path.join(destination, 'changed'), original);
    const scope = new FileDestination(destination);
    const batch = new FileBatch(scope, 9);
    await batch.add({ path: 'unchanged', content: Buffer.from('old'), previous: original, maxBytes: 10 });
    await batch.add({ path: 'changed', content: updated, previous: original, maxBytes: 10 });
    await assert.rejects(
      batch.add({ path: 'extra', content: updated, previous: null, maxBytes: 10 }),
      /memory limit/
    );
    await assert.rejects(
      batch.add({ path: 'oversized', content: updated, previous: null, maxBytes: 2 }),
      /Generated file exceeds size limit/
    );
    assert.equal(batch.copied, 0);
    assert.equal(await scope.readFile('changed', 10).then((value) => value?.toString()), 'old');
    await batch.write();
    assert.equal(batch.copied, 1);
    assert.equal(batch.backups.length, 1);
    assert.deepEqual(await scope.readFile(batch.backups[0], 10), original);
    assert.deepEqual(await scope.readFile('changed', 10), updated);
    assert.deepEqual(await scope.readFile('unchanged', 10), original);
    assert.equal(await scope.readFile('extra', 10), null);
  }));

test('a changed snapshot prevents every write in a file batch', async () =>
  fixture(async (_, destination) => {
    await mkdir(destination);
    const scope = new FileDestination(destination);
    const batch = new FileBatch(scope, 100);
    for (const name of ['first', 'second']) {
      await batch.add({ path: name, content: Buffer.from(name), previous: null, maxBytes: 10 });
    }
    await writeFile(path.join(destination, 'second'), 'external');
    await assert.rejects(batch.write(), /File changed before export: second/);
    assert.equal(batch.copied, 0);
    assert.equal(await scope.readFile('first', 10), null);
    assert.deepEqual(await scope.readFile('second', 10), Buffer.from('external'));
  }));

test('file batches recheck protected roots after staging and before the first write', async () =>
  fixture(async (root, destination) => {
    let roots = [path.join(root, 'source')];
    const scope = new FileDestination(destination, {
      roots: () => roots,
      message: 'Protected source overlap'
    });
    await scope.validateProtection();
    const batch = new FileBatch(scope, 100);
    await batch.add({ path: 'gamelist.xml', content: Buffer.from('xml'), previous: null, maxBytes: 10 });
    roots = [destination];
    await assert.rejects(batch.write(), /Protected source overlap/);
    assert.equal(batch.copied, 0);
    await assert.rejects(readdir(destination), { code: 'ENOENT' });
  }));

test('file batches recheck protected roots between individual writes', async () =>
  fixture(async (root, destination) => {
    const scope = new FileDestination(destination, {
      roots: () => [existsSync(path.join(destination, 'first')) ? destination : path.join(root, 'source')],
      message: 'Protected source overlap'
    });
    const batch = new FileBatch(scope, 100);
    for (const name of ['first', 'second']) {
      await batch.add({ path: name, content: Buffer.from(name), previous: null, maxBytes: 10 });
    }
    await assert.rejects(batch.write(), /Protected source overlap/);
    assert.equal(batch.copied, 1);
    assert.deepEqual(await readdir(destination), ['first']);
  }));

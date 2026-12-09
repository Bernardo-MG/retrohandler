import assert from 'node:assert/strict';
import { mkdtemp, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import type { IdentificationRepository } from '../../src/main/contracts/persistence';
import type { ArchiveReader } from '../../src/main/components/archives';
import { matchFingerprintCandidates } from '../../src/main/identification/fingerprint-matcher';
import { RomSource } from '../../src/main/identification/rom/rom-source';
import type { IdentificationResult, LibraryEntry } from '../../src/shared';
import { identificationService } from '../helpers/identification';

const data = Buffer.from('123456789');
const emptyArchive: ArchiveReader = { list: async () => [], open: async () => Readable.from([]) };

function entry(source: string, relativePath: string): LibraryEntry {
  return {
    id: relativePath,
    name: relativePath,
    systemId: 'nes',
    sourceSystemId: 'nes',
    source,
    folder: path.dirname(path.join(source, relativePath)),
    filename: path.basename(relativePath),
    bytes: data.length
  };
}

function repository(entries: LibraryEntry[]) {
  const commits: IdentificationResult[][] = [];
  const store: IdentificationRepository = {
    importDat: (dat) => ({ name: dat.name, count: dat.entries.length }),
    entriesForIdentification: (systemId) => entries.filter((item) => item.systemId === systemId),
    cachedFingerprint: () => null,
    matchFingerprint: () => ({ status: 'verified', title: 'Test game', datName: 'DAT' }),
    saveIdentification: (results) => {
      commits.push([...results]);
    }
  };
  return { store, commits };
}

async function temporary(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-identification-component-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('the fingerprint matcher preserves priority and ambiguity rules', () => {
  const crc = { game: 'CRC game', datName: 'DAT', evidence: 'crc' };
  const md5 = { game: 'MD5 game', datName: 'DAT', evidence: 'md5' };
  const sha1 = { game: 'SHA game', datName: 'DAT', evidence: 'sha1' };
  assert.deepEqual(matchFingerprintCandidates([]), { status: 'unknown', title: null, datName: null });
  assert.equal(matchFingerprintCandidates([crc]).status, 'probable');
  assert.equal(matchFingerprintCandidates([crc, md5]).title, 'MD5 game');
  assert.equal(matchFingerprintCandidates([md5, crc, sha1]).title, 'SHA game');
  assert.equal(matchFingerprintCandidates([sha1, { ...sha1, datName: 'Other DAT' }]).status, 'verified');
  assert.equal(matchFingerprintCandidates([sha1, { ...sha1, game: 'Conflict' }]).status, 'ambiguous');
});

test('source containment works even when the ROM source is a filesystem root', async () =>
  temporary(async (root) => {
    const file = path.join(root, 'game.nes');
    await writeFile(file, data);
    const source = path.parse(root).root;
    const target = { id: 'rom', source, folder: root, filename: 'game.nes' };
    const resolved = await RomSource.resolve(target);
    assert.equal(resolved.filename, file);
    await assert.rejects(
      RomSource.resolve({ id: 'outside', source: root, folder: path.dirname(root), filename: 'outside.nes' }),
      /outside ROM source/
    );
  }));

test('source validation rejects a replacement with the same size and mtime', async () =>
  temporary(async (root) => {
    const file = path.join(root, 'game.nes');
    const replacement = path.join(root, 'replacement');
    await writeFile(file, data);
    const original = await RomSource.resolve({ id: 'rom', source: root, folder: root, filename: 'game.nes' });
    await writeFile(replacement, Buffer.alloc(data.length));
    await utimes(replacement, original.stats.atime, original.stats.mtime);
    await rename(replacement, file);
    await assert.rejects(original.assertUnchanged(), /changed during identification/);
  }));

test('source validation rejects links escaping the ROM source', async (t) =>
  temporary(async (root) => {
    const outside = path.join(root, 'outside.nes');
    const romSource = path.join(root, 'source');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(romSource);
    await writeFile(outside, data);
    try {
      await symlink(outside, path.join(romSource, 'linked.nes'), 'file');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') {
        t.skip('Symbolic links are unavailable.');
        return;
      }
      throw error;
    }
    await assert.rejects(
      RomSource.resolve({ id: 'linked', source: romSource, folder: romSource, filename: 'linked.nes' }),
      /regular file/
    );
  }));

test('identification keeps the existing cache and progress behavior', async () =>
  temporary(async (root) => {
    const files = Array.from({ length: 11 }, (_, i) => entry(root, `game${i}.nes`));
    for (const file of files) {
      await writeFile(path.join(file.folder, file.filename), data);
    }
    const { store, commits } = repository(files);
    let cacheReads = 0;
    store.cachedFingerprint = (_romId, size, modifiedMs) => {
      cacheReads++;
      return { crc32: 'cbf43926', md5: 'm', sha1: 's', size, modifiedMs };
    };
    const progress: number[] = [];
    const receipt = await identificationService(store, emptyArchive).identifySystem('nes', {
      onProgress: (update) => progress.push(update.processed)
    });
    assert.equal(cacheReads, 11);
    assert.equal(receipt.verified, 11);
    assert.deepEqual(progress, [10, 11]);
    assert.equal(commits.length, 1);
    assert.equal(commits[0].length, 11);
    assert.ok(commits[0].every((result) => result.fingerprint?.sha1 === 's'));
  }));

test('identification includes every directory in the selected system', async () =>
  temporary(async (root) => {
    const other = path.join(root, 'other');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(other);
    await writeFile(path.join(root, 'first.nes'), data);
    await writeFile(path.join(other, 'second.nes'), data);
    await writeFile(path.join(other, 'third.nes'), data);
    const { store, commits } = repository([
      entry(root, 'first.nes'),
      entry(other, 'second.nes'),
      { ...entry(other, 'third.nes'), systemId: 'snes' }
    ]);
    const service = identificationService(store, emptyArchive);
    const receipts = await Promise.all([service.identifySystem('nes'), service.identifySystem('snes')]);
    assert.deepEqual(
      receipts.map((receipt) => receipt.verified),
      [2, 1]
    );
    assert.deepEqual(
      commits
        .flat()
        .map((result) => result.romId)
        .sort(),
      ['first.nes', 'second.nes', 'third.nes']
    );
    assert.deepEqual(commits.map((results) => results.length).sort(), [1, 2]);
  }));

test('cancellation at final progress saves nothing and permits retry', async () =>
  temporary(async (root) => {
    await writeFile(path.join(root, 'game.nes'), data);
    const { store, commits } = repository([entry(root, 'game.nes')]);
    const controller = new AbortController();
    const service = identificationService(store, emptyArchive);
    await assert.rejects(
      service.identifySystem('nes', {
        signal: controller.signal,
        onProgress: () => controller.abort()
      }),
      { name: 'AbortError' }
    );
    assert.equal(commits.length, 0);
    assert.equal((await service.identifySystem('nes')).verified, 1);
    assert.equal(commits.length, 1);
  }));

test('archive replacement is refused before an entry is opened', async () =>
  temporary(async (root) => {
    const file = path.join(root, 'game.zip');
    await writeFile(file, data);
    const { store, commits } = repository([entry(root, 'game.zip')]);
    let opened = false;
    const archive: ArchiveReader = {
      async list() {
        await writeFile(file, Buffer.from('changed archive'));
        return [{ name: 'game.nes', size: data.length, directory: false }];
      },
      async open() {
        opened = true;
        return Readable.from([data]);
      }
    };
    const result = await identificationService(store, archive).identifySystem('nes');
    assert.equal(result.errors, 1);
    assert.equal(opened, false);
    assert.equal(commits[0][0].fingerprint, null);
  }));

test('DAT importing reads and validates the catalogue before calling the repository', async () =>
  temporary(async (root) => {
    const { store } = repository([]);
    const service = identificationService(store, emptyArchive);
    const file = path.join(root, 'catalogue.dat');
    await writeFile(
      file,
      '<datafile><game name="Test"><rom name="test.nes" size="9" crc="cbf43926"/></game></datafile>'
    );
    assert.deepEqual(
      await service.importDat(file, async () => assert.fail('Unexpected replacement prompt')),
      {
        name: 'catalogue.dat',
        count: 1
      }
    );
    const approvals: boolean[] = [];
    store.importDat = (catalogue, replaceExisting) => {
      approvals.push(replaceExisting);
      return replaceExisting ? { name: catalogue.name, count: catalogue.entries.length } : null;
    };
    assert.equal(await service.importDat(file, async () => false), null);
    assert.deepEqual(await service.importDat(file, async (name) => name === 'catalogue.dat'), {
      name: 'catalogue.dat',
      count: 1
    });
    assert.deepEqual(approvals, [false, false, true]);
    await writeFile(file, '<!DOCTYPE datafile><datafile/>');
    await assert.rejects(
      service.importDat(file, async () => false),
      /DTD/
    );
  }));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const filename = path.join(directory, item.name);
    return item.isDirectory() ? sourceFiles(filename) : item.name.endsWith('.ts') ? [filename] : [];
  });
}

function imports(file: string): string[] {
  return ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles.map((item) => item.fileName);
}

test('identification and its reusable components do not import Electron, IPC or database internals', () => {
  const mainRoot = path.resolve(__dirname, '../../../src/main');
  const domain = path.join(mainRoot, 'identification');
  const components = path.join(mainRoot, 'components');
  const domainFiles = sourceFiles(domain);
  const utils = path.join(mainRoot, 'utils');
  const componentFiles = ['archives', 'hashing'].flatMap((folder) =>
    sourceFiles(path.join(components, folder))
  );
  for (const file of [...domainFiles, ...componentFiles]) {
    for (const reference of imports(file)) {
      assert.notEqual(reference, 'electron', file);
      if (reference.startsWith('.')) {
        const target = path.resolve(path.dirname(file), reference);
        assert.ok(!target.startsWith(path.join(mainRoot, 'database') + path.sep), `${file}: ${reference}`);
        assert.ok(!target.startsWith(path.join(mainRoot, 'ipc') + path.sep), `${file}: ${reference}`);
        if (componentFiles.includes(file)) {
          assert.ok(
            target.startsWith(components + path.sep) || target.startsWith(utils + path.sep),
            `${file}: ${reference}`
          );
        }
      }
    }
  }
});

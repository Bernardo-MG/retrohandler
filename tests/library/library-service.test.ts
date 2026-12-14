import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { ScanResult } from '../../src/shared';
import type { ScanRepository } from '../../src/main/contracts/persistence';
import { RomScanner } from '../../src/main/scanner';
import { FileSystemLibraryService } from '../../src/main/services/library/library-service';

class RecordingStore implements ScanRepository {
  scans: ScanResult[] = [];
  saveScan(result: ScanResult) {
    this.scans.push(result);
  }
}

async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-persistence-'));
  await writeFile(path.join(root, 'Example.nes'), 'rom-data');
  return root;
}

test('completed scan is persisted', async () => {
  const root = await fixture();
  try {
    const store = new RecordingStore();
    const library = new FileSystemLibraryService(store, new RomScanner());
    const result = await library.scanFolder(root, 'nes');
    assert.equal(result.games.length, 1);
    assert.equal(result.systemId, 'nes');
    assert.deepEqual(store.scans, [result]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('cancellation does not replace a saved ROM source scan', async () => {
  const root = await fixture();
  try {
    const store = new RecordingStore();
    const library = new FileSystemLibraryService(store, new RomScanner());
    const previous = await library.scanFolder(root, 'nes');
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(library.scanFolder(root, 'nes', { signal: controller.signal }), {
      name: 'AbortError'
    });
    assert.deepEqual(store.scans, [previous]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('invalid scan path does not overwrite persisted library', async () => {
  const root = await fixture();
  try {
    const store = new RecordingStore();
    const library = new FileSystemLibraryService(store, new RomScanner());
    const previous = await library.scanFolder(root, 'nes');
    await assert.rejects(library.scanFolder(path.join(root, 'missing'), 'nes'));
    assert.deepEqual(store.scans, [previous]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a persistence failure is reported rather than returning an unindexed scan', async () => {
  const root = await fixture();
  try {
    const library = new FileSystemLibraryService(
      {
        saveScan: () => {
          throw new Error('Storage unavailable');
        }
      },
      new RomScanner()
    );
    await assert.rejects(library.scanFolder(root, 'nes'), /Storage unavailable/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('library service does not persist a scan cancelled by an injected scanner', async () => {
  const store = new RecordingStore();
  const controller = new AbortController();
  const scanner = new RomScanner();
  scanner.scan = async (): Promise<ScanResult> => {
    controller.abort();
    return {
      source: '/games',
      systemId: 'nes',
      games: [],
      ignored: 0,
      scannedAt: new Date().toISOString()
    };
  };
  const library = new FileSystemLibraryService(store, scanner);
  await assert.rejects(library.scanFolder('/games', 'nes', { signal: controller.signal }), {
    name: 'AbortError'
  });
  assert.equal(store.scans.length, 0);
});

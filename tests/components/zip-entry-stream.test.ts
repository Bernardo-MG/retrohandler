import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { ZipEntryStream } from '../../src/main/components/archives/zip/zip-entry-stream';

const empty = { start: 5, compressed: 0, size: 0, crc: 0, method: 0 };

async function fixture(run: (filename: string) => Promise<void>): Promise<void> {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'rh-empty-zip-'));
  try {
    const filename = path.join(folder, 'archive.zip');
    await writeFile(filename, 'header and directory');
    await run(filename);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

test('zero-length stored entries pass through the normal verification pipeline', async () =>
  fixture(async (filename) => {
    assert.deepEqual(await buffer(ZipEntryStream.open(filename, empty)), Buffer.alloc(0));
    await assert.rejects(buffer(ZipEntryStream.open(filename, { ...empty, crc: 1 })), /integrity/);
    await assert.rejects(buffer(ZipEntryStream.open(filename, { ...empty, size: 1 })), /integrity/);
  }));

test('empty compressed data does not bypass decompression or cancellation', async () =>
  fixture(async (filename) => {
    await assert.rejects(buffer(ZipEntryStream.open(filename, { ...empty, method: 8 })));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(buffer(ZipEntryStream.open(filename, empty, controller.signal)), {
      name: 'AbortError'
    });
  }));

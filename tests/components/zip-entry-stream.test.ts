import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { addAbortSignal, PassThrough, Writable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { crc32, deflateRawSync } from 'node:zlib';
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

test('ZIP entries can feed another pipeline without exhausting error listener capacity', async () =>
  fixture(async (filename) => {
    const bytes = Buffer.from('archive entry data');
    for (const method of [0, 8]) {
      const compressed = method === 8 ? deflateRawSync(bytes) : bytes;
      await writeFile(filename, compressed);
      const controller = new AbortController();
      const entry = {
        start: 0,
        compressed: compressed.length,
        size: bytes.length,
        crc: crc32(bytes),
        method
      };
      const stream = ZipEntryStream.open(filename, entry, controller.signal);
      // ArchiveSource guards early errors and attaches its operation cancellation signal.
      stream.on('error', () => undefined);
      addAbortSignal(controller.signal, stream);
      const chunks: Buffer[] = [];
      const consumption = pipeline(
        stream,
        new PassThrough(),
        new Writable({
          write(chunk: Buffer, _encoding, callback) {
            chunks.push(chunk);
            callback();
          }
        }),
        { signal: controller.signal }
      );
      const listenerCount = stream.listenerCount('error');
      await consumption;
      assert.ok(
        listenerCount <= stream.getMaxListeners(),
        `Unexpected error listener count: ${listenerCount}`
      );
      assert.deepEqual(Buffer.concat(chunks), bytes);
      await assert.rejects(buffer(ZipEntryStream.open(filename, { ...entry, crc: 0 })), /integrity/);
    }
  }));

test('destroying a consuming pipeline cancels a composed ZIP entry', async () =>
  fixture(async (filename) => {
    const bytes = Buffer.alloc(256 * 1024, 97);
    const compressed = deflateRawSync(bytes);
    await writeFile(filename, compressed);
    const controller = new AbortController();
    const stream = ZipEntryStream.open(
      filename,
      { start: 0, compressed: compressed.length, size: bytes.length, crc: crc32(bytes), method: 8 },
      controller.signal
    );
    await assert.rejects(
      pipeline(
        stream,
        new Writable({
          write(_chunk, _encoding, callback) {
            controller.abort();
            callback();
          }
        }),
        { signal: controller.signal }
      ),
      { name: 'AbortError' }
    );
    assert.equal(stream.destroyed, true);
  }));

test('ZIP entry errors remain observable when the consumer attaches after decompression fails', async () =>
  fixture(async (filename) => {
    const stream = ZipEntryStream.open(filename, { ...empty, method: 8 });
    await new Promise<void>((resolve) => stream.once('close', resolve));
    assert.ok(stream.errored);
    await assert.rejects(buffer(stream));
  }));

test('destroying a ZIP entry before consumption closes the source', { timeout: 5000 }, async (t) =>
  fixture(async (filename) => {
    const bytes = Buffer.alloc(256 * 1024, 97);
    await writeFile(filename, bytes);
    const open = t.mock.method(fs, 'createReadStream');
    const stream = ZipEntryStream.open(filename, {
      start: 0,
      compressed: bytes.length,
      size: bytes.length,
      crc: crc32(bytes),
      method: 0
    });
    const source = open.mock.calls[0]?.result;
    assert.ok(source);
    const closed = new Promise<void>((resolve) => source.once('close', resolve));
    stream.destroy();
    await closed;
    assert.equal(source.destroyed, true);
  })
);

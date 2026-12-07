import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DiscDescriptorReader } from '../../src/main/scanner/disc-descriptor-reader';

test('descriptor references are case-insensitive, unique and local to the directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-descriptor-'));
  try {
    const reader = new DiscDescriptorReader();
    const filename = path.join(root, 'Game.CUE');
    await writeFile(
      filename,
      [
        'FILE "Track 01.BIN" BINARY',
        'FILE "track 01.bin" BINARY',
        'FILE track02.bin BINARY',
        'FILE "../outside.bin" BINARY',
        'FILE "sub\\outside.bin" BINARY',
        'FILE "C:\\outside.bin" BINARY'
      ].join('\r\n')
    );
    assert.equal(reader.supports(filename), true);
    assert.deepEqual(await reader.readTracks(filename), new Set(['track 01.bin', 'track02.bin']));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('GDI parsing skips the header and accepts quoted and unquoted track names', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-descriptor-'));
  try {
    const reader = new DiscDescriptorReader();
    const filename = path.join(root, 'Game.GDI');
    await writeFile(
      filename,
      '1 0 4 2352 header.bin 0\n1 0 4 2352 TRACK01.BIN 0\n2 450 4 2352 "Track 02.bin" 0'
    );
    assert.equal(reader.supports(filename), true);
    assert.deepEqual(await reader.readTracks(filename), new Set(['track01.bin', 'track 02.bin']));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

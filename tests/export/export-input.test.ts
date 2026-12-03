import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { prepareExportInput, type ExportLibrary } from '../../src/main/plugins/export/export-input';

function optionsFor(destination: string): ExportOptions {
  return { source: null, destination, includeArtwork: false, overrides: {} };
}

function game(source: string): LibraryEntry {
  return {
    id: source,
    source,
    name: 'Game',
    system: 'Nintendo Entertainment System',
    relativePath: 'Game.zip',
    extension: '.zip',
    bytes: 4
  };
}

test('export input validation precedes library access', async () => {
  const library: ExportLibrary = {
    queryLibrary() {
      assert.fail('Invalid input must not query the library');
    }
  };
  const options = optionsFor(path.resolve('destination'));
  const invalidDestination = { ...options, destination: 'relative' };
  await assert.rejects(prepareExportInput(library, invalidDestination), /absolute destination folder/);
  await assert.rejects(prepareExportInput(library, { ...options, source: 'relative' }), /Invalid collection/);
  for (const overrides of [null, [], 'invalid']) {
    const invalid = { ...options, overrides } as unknown as ExportOptions;
    await assert.rejects(prepareExportInput(library, invalid), /Invalid export options/);
  }
  const invalidArtwork = { ...options, includeArtwork: 'yes' } as unknown as ExportOptions;
  await assert.rejects(prepareExportInput(library, invalidArtwork), /Invalid export options/);
});

test('export input protects every indexed collection across short pages', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-export-input-')));
  try {
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    await mkdir(first);
    await mkdir(second);
    const entries = [game(first), game(second)];
    const offsets: number[] = [];
    const library: ExportLibrary = {
      queryLibrary(query) {
        offsets.push(query.offset);
        assert.equal(query.source, null);
        return { items: entries.slice(query.offset, query.offset + 1), total: entries.length };
      }
    };
    const destination = path.join(second, 'export');
    await assert.rejects(prepareExportInput(library, optionsFor(destination)), /overlaps a ROM collection/);
    assert.deepEqual(offsets, [0, 1]);
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

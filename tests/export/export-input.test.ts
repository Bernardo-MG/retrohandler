import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';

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
  const preparer = new ExportInputPreparer(library);
  const options = optionsFor(path.resolve('destination'));
  const invalidDestination = { ...options, destination: 'relative' };
  await assert.rejects(preparer.prepare(invalidDestination), /absolute destination folder/);
  await assert.rejects(preparer.prepare({ ...options, source: 'relative' }), /Invalid collection/);
  for (const overrides of [null, [], 'invalid']) {
    const invalid = { ...options, overrides } as unknown as ExportOptions;
    await assert.rejects(preparer.prepare(invalid), /Invalid export options/);
  }
  const invalidArtwork = { ...options, includeArtwork: 'yes' } as unknown as ExportOptions;
  await assert.rejects(preparer.prepare(invalidArtwork), /Invalid export options/);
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
    const preparer = new ExportInputPreparer(library);
    const destination = path.join(second, 'export');
    await assert.rejects(preparer.prepare(optionsFor(destination)), /overlaps a ROM collection/);
    assert.deepEqual(offsets, [0, 1]);
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('one input preparer reads current library contents for every preparation', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-export-input-')));
  try {
    const source = path.join(root, 'collection');
    await mkdir(source);
    const entry = game(source);
    let entries: LibraryEntry[] = [];
    const preparer = new ExportInputPreparer({
      queryLibrary: async () => ({ items: entries, total: entries.length })
    });
    const options = { ...optionsFor(path.join(root, 'export')), source };
    const first = await preparer.prepare(options);
    entries = [entry];
    const second = await preparer.prepare(options);
    assert.deepEqual(first.entries, []);
    assert.deepEqual(second.entries, [entry]);
    assert.notEqual(first.destination, second.destination);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

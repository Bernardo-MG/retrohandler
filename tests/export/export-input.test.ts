import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';

function optionsFor(destination: string): ExportOptions {
  return { systemId: null, destination, includeArtwork: false, overrides: {} };
}

function game(source: string): LibraryEntry {
  return {
    id: source,
    source,
    name: 'Game',
    systemId: 'nes',
    sourceSystemId: 'nes',
    folder: source,
    filename: 'Game.zip',
    bytes: 4
  };
}

test('export input protects every indexed directory across short pages', async () =>
  withTestDirectory('rh-export-input-', async (root) => {
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    await mkdir(first);
    await mkdir(second);
    const entries = [game(first), game(second)];
    const offsets: number[] = [];
    const library: ExportLibrary = {
      queryLibrary(query) {
        offsets.push(query.offset);
        assert.equal(query.systemId, null);
        return { items: entries.slice(query.offset, query.offset + 1), total: entries.length };
      }
    };
    const preparer = new ExportInputPreparer(library, { listRomSources: () => [] });
    const destination = path.join(second, 'export');
    await assert.rejects(preparer.prepare(optionsFor(destination)), /overlaps a ROM source/);
    assert.deepEqual(offsets, [0, 1]);
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  }));

test('one input preparer reads current library contents for every preparation', async () =>
  withTestDirectory('rh-export-input-', async (root) => {
    const source = path.join(root, 'source');
    await mkdir(source);
    const entry = game(source);
    let entries: LibraryEntry[] = [];
    const preparer = new ExportInputPreparer(
      {
        queryLibrary: async () => ({ items: entries, total: entries.length })
      },
      { listRomSources: () => [] }
    );
    const options = { ...optionsFor(path.join(root, 'export')), systemId: 'nes' };
    const first = await preparer.prepare(options);
    entries = [entry];
    const second = await preparer.prepare(options);
    assert.deepEqual(first.entries, []);
    assert.deepEqual(second.entries, [entry]);
    assert.notEqual(first.destination, second.destination);
  }));

test('selected systems include all their directories and protect even unselected empty sources', async () =>
  withTestDirectory('rh-export-system-', async (root) => {
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    const empty = path.join(root, 'empty');
    const entries = [game(first), game(second), { ...game(empty), systemId: 'snes', sourceSystemId: 'snes' }];
    const library: ExportLibrary = {
      queryLibrary(query) {
        assert.equal(query.systemId, 'nes');
        const selected = entries.filter((entry) => entry.systemId === query.systemId);
        return { items: selected.slice(query.offset, query.offset + 1), total: selected.length };
      }
    };
    const sources = {
      listRomSources: () => [
        { rootPath: empty, systemId: 'snes', gameCount: 0, scannedAt: '', ignored: 0, warningCount: 0 }
      ]
    };
    const preparer = new ExportInputPreparer(library, sources);
    const request = { ...optionsFor(path.join(root, 'export')), systemId: 'nes' };
    const prepared = await preparer.prepare(request);
    assert.deepEqual(
      prepared.entries.map((entry) => entry.source),
      [first, second]
    );
    await assert.rejects(
      preparer.prepare({ ...request, destination: path.join(empty, 'export') }),
      /overlaps a ROM source/
    );
    sources.listRomSources = () => [
      {
        rootPath: request.destination,
        systemId: 'snes',
        gameCount: 0,
        scannedAt: '',
        ignored: 0,
        warningCount: 0
      }
    ];
    await assert.rejects(
      preparer.validateDestination(prepared.destination, prepared.entries),
      /overlaps a ROM source/
    );
  }));

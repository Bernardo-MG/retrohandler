import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { protectedRoots } from '../helpers/protected-roots';
import { withTestDirectory } from '../helpers/test-directory';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { CollectionExportEntry } from '../../src/main/contracts/collection-export';
import { exportEntry } from '../helpers/export-entry';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';

function optionsFor(destination: string): ExportOptions {
  return { systemId: null, destination, includeArtwork: false, overrides: {} };
}

function game(source: string): CollectionExportEntry {
  return exportEntry(source, 'Game.zip', source, 'nes', 'Game');
}

test('export input protects every indexed directory in one selection', async () =>
  withTestDirectory('rh-export-input-', async (root) => {
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    await mkdir(first);
    await mkdir(second);
    const entries = [game(first), game(second)];
    const selections: (string | null)[] = [];
    const library: ExportLibrary = {
      selectExportEntries(systemId) {
        selections.push(systemId);
        assert.equal(systemId, null);
        return [...entries];
      }
    };
    const preparer = new ExportInputPreparer(library, { protectedRoots: () => [] });
    const destination = path.join(second, 'export');
    await assert.rejects(preparer.prepare(optionsFor(destination)), /overlaps a ROM source/);
    assert.deepEqual(selections, [null]);
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  }));

test('one input preparer reads current library contents for every preparation', async () =>
  withTestDirectory('rh-export-input-', async (root) => {
    const source = path.join(root, 'source');
    await mkdir(source);
    const entry = game(source);
    let entries: CollectionExportEntry[] = [];
    const preparer = new ExportInputPreparer(
      {
        selectExportEntries: async () => [...entries]
      },
      protectedRoots()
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
      selectExportEntries(systemId) {
        assert.equal(systemId, 'nes');
        const selected = entries.filter((entry) => entry.systemId === systemId);
        return selected;
      }
    };
    const sources = protectedRoots(() => [empty]);
    const preparer = new ExportInputPreparer(library, sources);
    const request = { ...optionsFor(path.join(root, 'export')), systemId: 'nes' };
    const prepared = await preparer.prepare(request);
    assert.deepEqual(
      prepared.entries.map((entry) => entry.path),
      [first, second]
    );
    await assert.rejects(
      preparer.prepare({ ...request, destination: path.join(empty, 'export') }),
      /overlaps a ROM source/
    );
    sources.protectedRoots = () => [request.destination];
    await assert.rejects(prepared.destination.validateProtection(), /overlaps a ROM source/);
  }));

test('export input rejects an oversized selection from any library implementation', async () =>
  withTestDirectory('rh-export-input-', async (root) => {
    const source = path.join(root, 'source');
    const library: ExportLibrary = {
      selectExportEntries: () => Array<CollectionExportEntry>(250_001).fill(game(source))
    };
    await assert.rejects(
      new ExportInputPreparer(library, protectedRoots()).prepare(optionsFor(path.join(root, 'export'))),
      /250,000 entry limit/
    );
  }));

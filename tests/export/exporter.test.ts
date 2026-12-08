import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { exportConfiguration } from '../helpers/export-configuration';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';
import { retroPiePaths } from '../../src/main/plugins/implementations/retropie/retropie-paths';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie/retropie-exporter';
import { createTestImageCache } from '../helpers/image-cache';

const optionsFor = (destination: string): ExportOptions => ({
  systemId: null,
  destination,
  includeArtwork: false,
  overrides: {}
});
const libraryFor = (entries: LibraryEntry[]): ExportLibrary => ({
  queryLibrary: async (query) => ({
    items: entries.slice(query.offset, query.offset + query.limit),
    total: entries.length
  })
});
const game = (source: string, relativePath: string): LibraryEntry => ({
  id: relativePath,
  source,
  folder: path.dirname(path.resolve(source, relativePath)),
  filename: path.basename(relativePath),
  name: relativePath,
  systemId: 'nes',
  sourceSystemId: 'nes',
  bytes: 4
});

async function fixture(
  run: (root: string, source: string, destination: string) => Promise<void>
): Promise<void> {
  await withTestDirectory('rh-exporter-', async (root) => {
    const source = path.join(root, 'source');
    await mkdir(source);
    await run(root, source, path.join(root, 'destination'));
  });
}

test('overlapping destinations are rejected before creating the platform resolver', async () =>
  fixture(async (root, source) => {
    let called = false;
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(libraryFor([]), {
        listRomSources: () => [
          { rootPath: source, systemId: 'snes', gameCount: 0, ignored: 0, warningCount: 0, scannedAt: '' }
        ]
      }),
      createTestImageCache(path.join(root, 'cache')),
      () => {
        called = true;
        throw new Error('unexpected');
      }
    );
    await assert.rejects(
      exportConfiguration(exporter, { ...optionsFor(path.join(source, 'export')), systemId: 'nes' }),
      /overlaps/
    );
    assert.equal(called, false);
  }));

test('RetroPie export writes gamelists without reading or copying ROMs', async () =>
  fixture(async (root, source, destination) => {
    const entries = [game(source, 'Game.zip')];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(libraryFor(entries), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'cache'))
    );
    assert.deepEqual(await exportConfiguration(exporter, optionsFor(destination)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    assert.match(await readFile(path.join(destination, 'roms/nes/gamelist.xml'), 'utf8'), /Game.zip/);
    assert.deepEqual(await readdir(source), []);
    await assert.rejects(readFile(path.join(destination, 'roms/nes/Game.zip')));
  }));

test('one exporter can prepare and execute independent destinations without a component lock', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(libraryFor([game(source, 'Game.zip')]), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    const otherOptions = optionsFor(path.join(root, 'other-destination'));
    // Application-level scheduling belongs to the caller. The destinations do not overlap.
    assert.deepEqual(
      await Promise.all([
        exportConfiguration(exporter, options),
        exportConfiguration(exporter, otherOptions)
      ]),
      [
        { copied: 1, warnings: [], skippedRoms: 0 },
        { copied: 1, warnings: [], skippedRoms: 0 }
      ]
    );
    assert.deepEqual(await exportConfiguration(exporter, options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('the exporter can retry after a preparation failure', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const library = libraryFor([game(source, 'Game.zip')]);
    let fail = false;
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(
        {
          async queryLibrary(query) {
            if (fail) throw new Error('Preparation failed');
            return library.queryLibrary(query);
          }
        },
        { listRomSources: () => [] }
      ),
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    fail = true;
    await assert.rejects(exportConfiguration(exporter, options), /Preparation failed/);
    await assert.rejects(readdir(destination));
    fail = false;
    assert.deepEqual(await exportConfiguration(exporter, options), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('library pagination uses actual returned counts and never skips short pages', async () =>
  fixture(async (_, source, destination) => {
    const entries = Array.from({ length: 5 }, (_, i) => game(source, `${i}.zip`));
    const offsets: number[] = [];
    const library: ExportLibrary = {
      async queryLibrary(query) {
        offsets.push(query.offset);
        return { items: entries.slice(query.offset, query.offset + 2), total: entries.length };
      }
    };
    const input = await new ExportInputPreparer(library, { listRomSources: () => [] }).prepare(
      optionsFor(destination)
    );
    assert.deepEqual(input.entries, entries);
    assert.deepEqual(offsets, [0, 2, 4]);
  }));

test('library pagination rejects oversized or stalled results', async () =>
  fixture(async (_, source, destination) => {
    const item = game(source, 'Game.zip');
    const oversized: ExportLibrary = { queryLibrary: async () => ({ items: [item], total: 250001 }) };
    const stalled: ExportLibrary = { queryLibrary: async () => ({ items: [], total: 1 }) };
    await assert.rejects(
      new ExportInputPreparer(oversized, { listRomSources: () => [] }).prepare(optionsFor(destination)),
      /Library changed during export preparation/
    );
    await assert.rejects(
      new ExportInputPreparer(stalled, { listRomSources: () => [] }).prepare(optionsFor(destination)),
      /Library changed during export preparation/
    );
  }));

test('RetroPie layout consistently resolves references and target paths for the same system', () => {
  const platforms = new RetroPiePlatformResolver({ custom: 'custom' });
  assert.equal(platforms.resolveSystem('custom'), 'custom');
  assert.equal(
    path.posix.join(retroPiePaths.system('custom'), retroPiePaths.artwork('cover.png')),
    'roms/custom/images/cover.png'
  );
  assert.equal(
    path.posix.join(retroPiePaths.system('custom'), retroPiePaths.gamelist),
    'roms/custom/gamelist.xml'
  );
  assert.equal(
    RetroPieGameList.normalizeGameReference('~/RetroPie/roms/custom/Game.zip', 'custom'),
    'Game.zip'
  );
  assert.equal(
    RetroPieGameList.normalizeGameReference('/home/pi/RetroPie/roms/nes/Game.zip', 'custom'),
    null
  );
  assert.equal(RetroPieGameList.normalizeGameReference('../Game.zip', 'custom'), null);
  assert.equal(RetroPieGameList.normalizeGameReference('./nested/Game.zip', 'custom'), 'nested/Game.zip');
  assert.equal(
    RetroPieGameList.normalizeGameReference('/home/pi/RetroPie/roms/custom/Game.zip', 'custom'),
    'Game.zip'
  );
  assert.equal(RetroPieGameList.normalizeGameReference('C:/Game.zip', 'custom'), null);
  assert.equal(RetroPieGameList.normalizeGameReference('nested\\Game.zip', 'custom'), null);
});

test('concurrent exports from one RetroPie exporter keep their layout and files independent', async () =>
  fixture(async (root, source, destination) => {
    const otherSource = path.join(root, 'other-source');
    await mkdir(otherSource);
    await writeFile(path.join(source, 'First.zip'), 'data');
    await writeFile(path.join(otherSource, 'Second.zip'), 'data');
    const entries = [game(source, 'First.zip'), { ...game(otherSource, 'Second.zip'), systemId: 'snes' }];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(
        {
          async queryLibrary(query) {
            const selected = entries.filter((entry) => !query.systemId || entry.systemId === query.systemId);
            return {
              items: selected.slice(query.offset, query.offset + query.limit),
              total: selected.length
            };
          }
        },
        { listRomSources: () => [] }
      ),
      createTestImageCache(path.join(root, 'cache'))
    );
    const otherDestination = path.join(root, 'other-destination');
    const [first, second] = await Promise.all([
      exportConfiguration(exporter, {
        ...optionsFor(destination),
        systemId: 'nes',
        overrides: { nes: 'first' }
      }),
      exportConfiguration(exporter, {
        ...optionsFor(otherDestination),
        systemId: 'snes',
        overrides: { snes: 'second' }
      })
    ]);
    assert.equal(first.copied, 1);
    assert.equal(second.copied, 1);
    assert.deepEqual(first.warnings, []);
    assert.deepEqual(second.warnings, []);
    const firstXml = await readFile(path.join(destination, 'roms/first/gamelist.xml'), 'utf8');
    const secondXml = await readFile(path.join(otherDestination, 'roms/second/gamelist.xml'), 'utf8');
    assert.match(firstXml, /First\.zip/);
    assert.doesNotMatch(firstXml, /Second\.zip/);
    assert.match(secondXml, /Second\.zip/);
    assert.doesNotMatch(secondXml, /First\.zip/);
    await assert.rejects(readdir(path.join(destination, 'roms/second')), { code: 'ENOENT' });
    await assert.rejects(readdir(path.join(otherDestination, 'roms/first')), { code: 'ENOENT' });
    await assert.rejects(readFile(path.join(destination, 'roms/first/First.zip')));
    await assert.rejects(readFile(path.join(otherDestination, 'roms/second/Second.zip')));
  }));

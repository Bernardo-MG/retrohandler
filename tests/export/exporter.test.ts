import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { romSources } from '../helpers/rom-sources';
import { withTestDirectory } from '../helpers/test-directory';
import { exportConfiguration, retroPieExportService } from '../helpers/export-configuration';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';
import { retroPiePaths } from '../../src/main/plugins/implementations/retropie/retropie-paths';
import { createTestImageCache } from '../helpers/image-cache';

const optionsFor = (destination: string): ExportOptions => ({
  systemId: null,
  destination,
  includeArtwork: false,
  overrides: {}
});
const libraryFor = (entries: LibraryEntry[]): ExportLibrary => ({
  selectExportEntries: async (systemId) =>
    entries.filter((entry) => systemId === null || entry.systemId === systemId)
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
    const service = retroPieExportService(
      new ExportInputPreparer(
        libraryFor([]),
        romSources(() => [
          { rootPath: source, systemId: 'snes', gameCount: 0, ignored: 0, warningCount: 0, scannedAt: '' }
        ])
      ),
      createTestImageCache(path.join(root, 'cache')),
      () => {
        called = true;
        throw new Error('unexpected');
      }
    );
    await assert.rejects(
      exportConfiguration(service, { ...optionsFor(path.join(source, 'export')), systemId: 'nes' }),
      /overlaps/
    );
    assert.equal(called, false);
  }));

test('RetroPie export writes gamelists without reading or copying ROMs', async () =>
  fixture(async (root, source, destination) => {
    const entries = [game(source, 'Game.zip')];
    const service = retroPieExportService(
      new ExportInputPreparer(libraryFor(entries), romSources()),
      createTestImageCache(path.join(root, 'cache'))
    );
    assert.deepEqual(await exportConfiguration(service, optionsFor(destination)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    assert.match(await readFile(path.join(destination, 'roms/nes/gamelist.xml'), 'utf8'), /Game.zip/);
    assert.deepEqual(await readdir(source), []);
    await assert.rejects(readFile(path.join(destination, 'roms/nes/Game.zip')));
  }));

test('one service can prepare and execute independent destinations without a component lock', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const service = retroPieExportService(
      new ExportInputPreparer(libraryFor([game(source, 'Game.zip')]), romSources()),
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    const otherOptions = optionsFor(path.join(root, 'other-destination'));
    // Application-level scheduling belongs to the caller. The destinations do not overlap.
    assert.deepEqual(
      await Promise.all([exportConfiguration(service, options), exportConfiguration(service, otherOptions)]),
      [
        { copied: 1, warnings: [], skippedRoms: 0 },
        { copied: 1, warnings: [], skippedRoms: 0 }
      ]
    );
    assert.deepEqual(await exportConfiguration(service, options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('the service can retry after a preparation failure', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const library = libraryFor([game(source, 'Game.zip')]);
    let fail = false;
    const service = retroPieExportService(
      new ExportInputPreparer(
        {
          async selectExportEntries(systemId) {
            if (fail) throw new Error('Preparation failed');
            return library.selectExportEntries(systemId);
          }
        },
        romSources()
      ),
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    fail = true;
    await assert.rejects(exportConfiguration(service, options), /Preparation failed/);
    await assert.rejects(readdir(destination));
    fail = false;
    assert.deepEqual(await exportConfiguration(service, options), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('export preparation reads one complete selection', async () =>
  fixture(async (_, source, destination) => {
    const entries = Array.from({ length: 5 }, (_, i) => game(source, `${i}.zip`));
    const selections: (string | null)[] = [];
    const library: ExportLibrary = {
      async selectExportEntries(systemId) {
        selections.push(systemId);
        return [...entries];
      }
    };
    const input = await new ExportInputPreparer(library, romSources()).prepare(optionsFor(destination));
    assert.deepEqual(input.entries, entries);
    assert.deepEqual(selections, [null]);
  }));

test('RetroPie layout consistently resolves target paths for the same system', () => {
  const entry = { ...game('/source', 'Game.zip'), systemId: 'custom' };
  const result = new RetroPieValidator().validate([entry], { custom: 'custom' });
  assert.ok(result.references.has('roms/custom/game.zip'));
  assert.equal(
    path.posix.join(retroPiePaths.folder('custom'), retroPiePaths.artwork('cover.png')),
    'roms/custom/images/cover.png'
  );
  assert.equal(
    path.posix.join(retroPiePaths.folder('custom'), retroPiePaths.gamelist),
    'roms/custom/gamelist.xml'
  );
});

test('concurrent exports from one RetroPie service keep their layout and files independent', async () =>
  fixture(async (root, source, destination) => {
    const otherSource = path.join(root, 'other-source');
    await mkdir(otherSource);
    await writeFile(path.join(source, 'First.zip'), 'data');
    await writeFile(path.join(otherSource, 'Second.zip'), 'data');
    const entries = [game(source, 'First.zip'), { ...game(otherSource, 'Second.zip'), systemId: 'snes' }];
    const service = retroPieExportService(
      new ExportInputPreparer(
        {
          async selectExportEntries(systemId) {
            const selected = entries.filter((entry) => !systemId || entry.systemId === systemId);
            return selected;
          }
        },
        romSources()
      ),
      createTestImageCache(path.join(root, 'cache'))
    );
    const otherDestination = path.join(root, 'other-destination');
    const [first, second] = await Promise.all([
      exportConfiguration(service, {
        ...optionsFor(destination),
        systemId: 'nes',
        overrides: { nes: 'first' }
      }),
      exportConfiguration(service, {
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

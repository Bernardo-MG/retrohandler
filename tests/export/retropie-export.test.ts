import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { exportConfiguration } from '../helpers/export-configuration';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie/retropie-exporter';
import { createTestImageCache } from '../helpers/image-cache';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';

const gamelist = new RetroPieGameList('nes');

const entry = (source: string, relativePath: string, systemId = 'nes'): LibraryEntry => ({
  id: path.resolve(source, relativePath),
  name: 'A & B <Game>',
  systemId,
  sourceSystemId: systemId,
  source,
  folder: path.dirname(path.resolve(source, relativePath)),
  filename: path.basename(relativePath),
  bytes: 4,
  metadata: {
    romId: path.resolve(source, relativePath),
    title: 'Hello & <World>',
    description: 'Line <1> & next',
    released: '1992-03-04',
    developer: 'A & B',
    publisher: '',
    genre: '',
    provider: 'manual',
    providerId: null,
    providerSlug: null,
    artworkId: null
  }
});
const library = (items: LibraryEntry[]): ExportLibrary => ({
  queryLibrary: async (q) => ({
    items: items
      .filter((x) => q.systemId === null || q.systemId === x.systemId)
      .slice(q.offset, q.offset + q.limit),
    total: items.filter((x) => q.systemId === null || x.systemId === q.systemId).length
  })
});
const options = (destination: string): ExportOptions => ({
  systemId: null,
  destination,
  includeArtwork: false,
  overrides: {}
});

async function fixture(fn: (root: string, source: string, destination: string) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-export-'));
  const source = path.join(root, 'source');
  const destination = path.join(root, 'destination');
  await mkdir(source);
  try {
    await fn(root, source, destination);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('gamelist contains escaped metadata and relative image paths', () => {
  const xml = gamelist
    .generateOrMerge([{ entry: entry('/roms', 'foo.zip'), image: 'a.png' }], null)
    .toString('utf8');
  assert.match(xml, /<name>Hello &amp; &lt;World&gt;<\/name>/);
  assert.match(xml, /<desc>Line &lt;1&gt; &amp; next<\/desc>/);
  assert.match(xml, /<releasedate>19920304T000000<\/releasedate>/);
  assert.match(xml, /<path>\.\/foo.zip<\/path>/);
  assert.match(xml, /<image>\.\/images\/a.png<\/image>/);
});

test('release year and year-month are exported as valid EmulationStation dates', () => {
  const game = entry('/roms', 'Game.zip');
  const render = (released: string) => {
    game.metadata = { ...game.metadata!, released };
    return gamelist.generateOrMerge([{ entry: game, image: null }], null).toString('utf8');
  };
  assert.match(render('1992'), /<releasedate>19920101T000000<\/releasedate>/);
  assert.match(render('1992-03'), /<releasedate>19920301T000000<\/releasedate>/);
  assert.match(render('1992-03-04'), /<releasedate>19920304T000000<\/releasedate>/);
  assert.match(render('2000-02-29'), /<releasedate>20000229T000000<\/releasedate>/);
  assert.match(render(' 1992 '), /<releasedate>19920101T000000<\/releasedate>/);
});

test('invalid or impossible release dates are omitted', () => {
  const game = entry('/roms', 'Game.zip');
  for (const released of [
    '',
    '0000',
    '1992-00',
    '1992-13',
    '1992-02-30',
    '1900-02-29',
    '1992-04-31',
    '1992-1',
    '1992/03',
    'about 1992'
  ]) {
    game.metadata = { ...game.metadata!, released };
    const xml = gamelist.generateOrMerge([{ entry: game, image: null }], null).toString('utf8');
    assert.doesNotMatch(xml, /<releasedate>/, `invalid date: ${released}`);
  }
});

test('direct export writes XML but never copies ROMs', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Game.zip'), 'data');
    const lib = library([entry(src, 'Game.zip')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    await assert.rejects(readdir(dst));
    assert.deepEqual(await exportConfiguration(exporter, options(dst)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'Game.zip')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'));
    assert.match(xml.toString('utf8'), /\.\/Game.zip/);
    assert.equal((await readFile(path.join(src, 'Game.zip'))).toString(), 'data');
  }));

test('an offline ROM source can export gamelists using catalogue entries only', async () =>
  fixture(async (_, src, dst) => {
    await rm(src, { recursive: true });
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, 'Offline.zip')]), { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exportConfiguration(exporter, { ...options(dst), systemId: 'nes' });
    assert.deepEqual(receipt, { copied: 1, warnings: [], skippedRoms: 0 });
    assert.match(await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8'), /Offline\.zip/);
    await assert.rejects(readdir(src));
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'Offline.zip')));
  }));

test('existing destination ROM is preserved and referenced without overwrite', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'A.zip'), 'new!');
    await mkdir(path.join(dst, 'roms', 'nes'), { recursive: true });
    await writeFile(path.join(dst, 'roms', 'nes', 'A.zip'), 'keep');
    const lib = library([entry(src, 'A.zip')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exportConfiguration(exporter, options(dst)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    assert.equal(await readFile(path.join(dst, 'roms', 'nes', 'A.zip'), 'utf8'), 'keep');
    assert.match(await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8'), /A.zip/);
  }));

test('preparation lists conflicts across folders and romSources without writing files', async () =>
  fixture(async (root, src, dst) => {
    const other = path.join(root, 'second');
    const entries = [
      entry(src, 'one/Same.zip'),
      entry(src, 'two/same.ZIP'),
      entry(other, 'Same.zip'),
      entry(src, 'Same.zip', 'snes'),
      entry(src, 'Unknown.zip', 'unmapped')
    ];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(entries), { listRomSources: () => [] }),
      { maxImageBytes: 1024, read: async () => assert.fail('Unresolved selection must not read artwork') }
    );
    const request = { ...options(dst), includeArtwork: true };
    const preparation = await exporter.prepare(request);
    const { validation } = preparation;
    assert.equal(validation.exportableRoms, 2);
    assert.equal(validation.skippedRoms, 3);
    assert.deepEqual(validation.warnings, ['Unmapped system: unmapped']);
    assert.deepEqual(validation.collisions, [
      {
        path: 'roms/nes/same.zip',
        candidates: entries.slice(0, 3).map((rom) => ({
          id: rom.id,
          source: rom.source,
          path: path.join(rom.folder, rom.filename)
        }))
      }
    ]);
    await assert.rejects(preparation.resolve({}), /Resolve all filename collisions/);
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
  }));

test('unknown platform can be configured, and overlapping destination rejected', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Mystery.zip'), 'data');
    const lib = library([entry(src, 'Mystery.zip', 'unmapped')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'art'))
    );
    await assert.rejects(exporter.prepare(options(dst)), /Unmapped/);
    const mapped = await exportConfiguration(exporter, {
      ...options(dst),
      overrides: { unmapped: 'nes' }
    });
    assert.equal(mapped.warnings?.length, 0);
    await assert.rejects(exporter.prepare(options(path.join(src, 'export'))), /overlaps/);
  }));

test('export preparation paginates large libraries instead of exporting only the visible page', async () =>
  fixture(async (_, src, dst) => {
    const items: LibraryEntry[] = [];
    for (let i = 0; i < 205; i++) {
      const name = `Game-${i}.zip`;
      await writeFile(path.join(src, name), 'data');
      items.push(entry(src, name));
    }
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(items), { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exportConfiguration(exporter, options(dst));
    assert.equal(receipt.skippedRoms, 0);
    assert.equal(receipt.warnings?.length, 0);
    assert.equal(
      (await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8')).match(/<game>/g)?.length,
      205
    );
  }));

test('ROM references use catalogue filenames without inspecting source paths', async () =>
  fixture(async (root, src, dst) => {
    await writeFile(path.join(root, 'outside.zip'), 'data');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, '../outside.zip')]), { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exportConfiguration(exporter, options(dst)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    assert.match(
      await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8'),
      /<path>\.\/outside\.zip<\/path>/
    );
    assert.equal(await readFile(path.join(root, 'outside.zip'), 'utf8'), 'data');
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'outside.zip')));
  }));

test('ROM references preserve filenames that are not portable across filesystems', async () =>
  fixture(async (_, src, dst) => {
    const filenames = ['Mario: World.zip', 'CON.zip', 'Game?.zip'];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(filenames.map((filename) => entry(src, filename))), {
        listRomSources: () => []
      }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const optionsForExport = options(dst);
    assert.deepEqual(await exportConfiguration(exporter, optionsForExport), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    for (const filename of filenames) {
      assert.ok(xml.includes(`<path>./${filename}</path>`));
    }
    assert.deepEqual(await readdir(path.join(dst, 'roms', 'nes')), ['gamelist.xml']);
    assert.deepEqual(await exportConfiguration(exporter, optionsForExport), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('export uses effective per-ROM metadata system rather than scanner system', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Unidentified.zip'), 'data');
    const game = entry(src, 'Unidentified.zip', 'unmapped');
    game.systemId = 'snes'; // Effective system returned by the SQLite library browser.
    game.metadata = { ...game.metadata!, systemOverride: 'snes' };
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([game]), { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exportConfiguration(exporter, options(dst));
    assert.equal(receipt.warnings?.length, 0);
    await assert.rejects(readFile(path.join(dst, 'roms', 'snes', 'Unidentified.zip')));
    assert.match(await readFile(path.join(dst, 'roms', 'snes', 'gamelist.xml'), 'utf8'), /Unidentified.zip/);
  }));

test('export skips unmapped games and writes gamelist only for mapped ROMs', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Ready.zip'), 'ready');
    await writeFile(path.join(src, 'Unmapped.zip'), 'unknown');
    const lib = library([entry(src, 'Ready.zip'), entry(src, 'Unmapped.zip', 'unmapped')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exportConfiguration(exporter, options(dst));
    assert.equal(receipt.copied, 1);
    assert.equal(receipt.skippedRoms, 1);
    assert.ok(receipt.warnings?.some((w) => w.includes('Unmapped system')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.match(xml, /Ready.zip/);
    assert.doesNotMatch(xml, /Unmapped.zip/);
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'Unmapped.zip')));
    assert.equal(await readFile(path.join(src, 'Unmapped.zip'), 'utf8'), 'unknown');
  }));

test('export writes only the selected ROM for each conflicting destination', async () =>
  fixture(async (root, src, dst) => {
    const other = path.join(root, 'other');
    const first = entry(src, 'Same.zip');
    const second = entry(other, 'Same.zip');
    first.metadata = { ...first.metadata!, title: 'First game' };
    second.metadata = { ...second.metadata!, title: 'Selected game' };
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([first, second]), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const request = { ...options(dst), systemId: 'nes' };
    const preparation = await exporter.prepare(request);
    const { collisions } = preparation.validation;
    const execute = await preparation.resolve({ [collisions[0].path]: second.id });
    const receipt = await execute();
    assert.equal(receipt.skippedRoms, 1);
    assert.ok(receipt.warnings?.some((warning) => warning.includes('Filename collision')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.equal((xml.match(/<game>/g) ?? []).length, 1);
    assert.match(xml, /<name>Selected game<\/name>/);
    assert.doesNotMatch(xml, /First game/);
  }));

test('systems mapped to the same destination share one gamelist and resolve collisions globally', async () =>
  fixture(async (root, src, dst) => {
    const first = entry(src, 'one/Same.zip', 'nes');
    const second = entry(src, 'two/Same.zip', 'snes');
    const third = entry(src, 'Other.zip', 'snes');
    first.metadata = { ...first.metadata!, title: 'First game' };
    second.metadata = { ...second.metadata!, title: 'Selected game' };
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([first, second, third]), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const preparation = await exporter.prepare({ ...options(dst), overrides: { snes: 'nes' } });
    assert.equal(preparation.validation.exportableRoms, 2);
    assert.equal(preparation.validation.skippedRoms, 1);
    assert.deepEqual(
      preparation.validation.collisions.map(({ path, candidates }) => ({
        path,
        ids: candidates.map(({ id }) => id)
      })),
      [{ path: 'roms/nes/same.zip', ids: [first.id, second.id] }]
    );
    await assert.rejects(preparation.resolve({}), /Resolve all filename collisions/);
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
    const execute = await preparation.resolve({ 'roms/nes/same.zip': second.id });
    const receipt = await execute();
    assert.equal(receipt.copied, 1);
    assert.equal(receipt.skippedRoms, 1);
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.equal((xml.match(/<game>/g) ?? []).length, 2);
    assert.match(xml, /<name>Selected game<\/name>/);
    assert.match(xml, /Other\.zip/);
    assert.doesNotMatch(xml, /First game/);
    assert.deepEqual(await readdir(path.join(dst, 'roms')), ['nes']);
  }));

test('preparation accepts exactly one valid choice for every collision', async () =>
  fixture(async (root, src, dst) => {
    const first = entry(src, 'one/Same.zip');
    const second = entry(src, 'two/Same.zip');
    const third = entry(src, 'one/New.zip');
    const fourth = entry(src, 'two/New.zip');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([first, second, third, fourth]), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const preparation = await exporter.prepare(options(dst));
    const same = 'roms/nes/same.zip';
    const other = 'roms/nes/new.zip';
    await assert.rejects(preparation.resolve({ [same]: first.id }), /Resolve all filename collisions/);
    await assert.rejects(
      preparation.resolve({ [same]: 'missing', [other]: third.id }),
      /Invalid ROM selection/
    );
    await assert.rejects(
      preparation.resolve({ [same]: first.id, [other]: third.id, 'roms/nes/unknown.zip': first.id }),
      /Invalid export filename collision selection/
    );
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
  }));

test('export uses the captured ROM selection and mappings without querying the library again', async () =>
  fixture(async (root, src, dst) => {
    const first = entry(src, 'one/Same.zip');
    const second = entry(src, 'two/Same.zip');
    second.metadata = { ...second.metadata!, title: 'Selected game' };
    const entries = [first, second];
    const lib = library(entries);
    let queries = 0;
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(
        {
          queryLibrary: (query) => {
            queries++;
            return lib.queryLibrary(query);
          }
        },
        { listRomSources: () => [] }
      ),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const request = options(dst);
    const preparation = await exporter.prepare(request);
    entries.splice(0, entries.length, entry(src, 'New.zip'));
    request.overrides.nes = 'snes';
    const execute = await preparation.resolve({ 'roms/nes/same.zip': second.id });
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
    const receipt = await execute();
    assert.equal(queries, 1);
    assert.equal(receipt.skippedRoms, 1);
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.match(xml, /<name>Selected game<\/name>/);
    assert.doesNotMatch(xml, /New\.zip/);
  }));

test('when all systems are unmapped there is nothing to export', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Unmapped.zip'), 'data');
    const lib = library([entry(src, 'Unmapped.zip', 'unmapped')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    await assert.rejects(exportConfiguration(exporter, options(dst)), /No exportable ROMs/);
  }));

test('system preparation rejects reserved destination directory names', async () =>
  fixture(async (root, src, dst) => {
    await writeFile(path.join(src, 'Game.zip'), 'data');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, 'Game.zip')]), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const request = { ...options(dst), overrides: { nes: 'con' } };
    const preparation = await exporter.prepare(request);
    const execute = await preparation.resolve({});
    await assert.rejects(execute(), /Invalid export destination path/);
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
  }));

test('unavailable artwork references do not exclude ROMs from export', async () =>
  fixture(async (root, src, dst) => {
    const artworkId = '../invalid.png';
    const games = ['First.zip', 'Second.zip'].map((filename) => {
      const game = entry(src, filename);
      game.metadata = { ...game.metadata!, artworkId };
      return game;
    });
    games.push(entry(src, 'NoArtwork.zip'));
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(games), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    assert.deepEqual(await exportConfiguration(exporter, { ...options(dst), includeArtwork: true }), {
      copied: 1,
      warnings: [`Cached artwork unavailable: ${artworkId}`],
      skippedRoms: 0
    });
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    for (const game of games) {
      assert.ok(xml.includes(`<path>./${game.filename}</path>`));
    }
    assert.doesNotMatch(xml, /<image>/);
    assert.deepEqual(await readdir(path.join(dst, 'roms', 'nes')), ['gamelist.xml']);
  }));

test('export preserves stored ROM filenames regardless of archive format', async () =>
  fixture(async (_, src, dst) => {
    const names = ['Game.7Z', 'Game.rar', 'Game & More.zip'];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(names.map((name) => entry(src, name))), { listRomSources: () => [] }),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exportConfiguration(exporter, options(dst)), {
      copied: 1,
      warnings: [],
      skippedRoms: 0
    });
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.ok(xml.includes('<path>./Game.7Z</path>'));
    assert.ok(xml.includes('<path>./Game.rar</path>'));
    assert.ok(xml.includes('<path>./Game &amp; More.zip</path>'));
    assert.deepEqual(await readdir(src), []);
  }));

test('preparation reports unsupported filenames and rejects generated file collisions', async () =>
  fixture(async (root, src, dst) => {
    const invalid = { ...entry(src, 'Invalid.zip'), filename: '../Invalid.zip' };
    const entries = [entry(src, 'Valid.zip'), invalid];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(entries), { listRomSources: () => [] }),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const request = options(dst);
    assert.deepEqual((await exporter.prepare(request)).validation, {
      exportableRoms: 1,
      skippedRoms: 1,
      warnings: ['Unsupported filename: ../Invalid.zip'],
      collisions: []
    });
    entries.push(entry(src, 'GAMELIST.XML'));
    await assert.rejects(exporter.prepare(request), /Duplicate export destination/);
    await assert.rejects(readdir(dst), { code: 'ENOENT' });
  }));

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie/retropie-exporter';
import { createTestImageCache } from '../helpers/image-cache';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';

const gamelist = new RetroPieGameList('nes');

const entry = (
  source: string,
  relativePath: string,
  system = 'Nintendo Entertainment System'
): LibraryEntry => ({
  id: relativePath,
  name: 'A & B <Game>',
  system,
  source,
  folder: path.dirname(path.resolve(source, relativePath)),
  filename: path.basename(relativePath),
  bytes: 4,
  metadata: {
    romId: relativePath,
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
      .filter((x) => q.source === null || q.source === x.source)
      .slice(q.offset, q.offset + q.limit),
    total: items.filter((x) => q.source === null || x.source === q.source).length
  })
});
const options = (destination: string): ExportOptions => ({
  source: null,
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
    return gamelist
      .generateOrMerge([{ entry: game, image: null }], null)
      .toString('utf8');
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
    const xml = gamelist
      .generateOrMerge([{ entry: game, image: null }], null)
      .toString('utf8');
    assert.doesNotMatch(xml, /<releasedate>/, `invalid date: ${released}`);
  }
});

test('direct export writes XML but never copies ROMs', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Game.zip'), 'data');
    const lib = library([entry(src, 'Game.zip')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(src, 'artwork'))
    );
    await assert.rejects(readdir(dst));
    assert.deepEqual(await exporter.execute(options(dst)), { copied: 1, warnings: [], skippedRoms: 0 });
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'Game.zip')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'));
    assert.match(xml.toString('utf8'), /\.\/Game.zip/);
    assert.equal((await readFile(path.join(src, 'Game.zip'))).toString(), 'data');
  }));

test('an offline collection can export gamelists using catalogue entries only', async () =>
  fixture(async (_, src, dst) => {
    await rm(src, { recursive: true });
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, 'Offline.zip')])),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exporter.execute({ ...options(dst), source: src });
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
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exporter.execute(options(dst)), { copied: 1, warnings: [], skippedRoms: 0 });
    assert.equal(await readFile(path.join(dst, 'roms', 'nes', 'A.zip'), 'utf8'), 'keep');
    assert.match(await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8'), /A.zip/);
  }));

test('duplicate names from different collections are reported as warnings', async () =>
  fixture(async (root, src, dst) => {
    const other = path.join(root, 'second');
    await mkdir(other);
    await writeFile(path.join(src, 'Same.zip'), 'aaaa');
    await writeFile(path.join(other, 'Same.zip'), 'bbbb');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, 'Same.zip'), entry(other, 'Same.zip')])),
      createTestImageCache(path.join(root, 'art'))
    );
    const receipt = await exporter.execute(options(dst));
    assert.ok(receipt.warnings?.some((x) => x.includes('Filename collision')));
    assert.equal(receipt.skippedRoms, 1);
  }));

test('unknown platform can be configured, and overlapping destination rejected', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Mystery.zip'), 'data');
    const lib = library([entry(src, 'Mystery.zip', 'Needs identification')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(src, 'art'))
    );
    await assert.rejects(exporter.execute(options(dst)), /Unmapped/);
    const mapped = await exporter.execute({
      ...options(dst),
      overrides: { 'Needs identification': 'nes' }
    });
    assert.equal(mapped.warnings?.length, 0);
    await assert.rejects(exporter.execute(options(path.join(src, 'export'))), /overlaps/);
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
      new ExportInputPreparer(library(items)),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exporter.execute(options(dst));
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
      new ExportInputPreparer(library([entry(src, '../outside.zip')])),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exporter.execute(options(dst)), { copied: 1, warnings: [], skippedRoms: 0 });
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
      new ExportInputPreparer(library(filenames.map((filename) => entry(src, filename)))),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const optionsForExport = options(dst);
    assert.deepEqual(await exporter.execute(optionsForExport), { copied: 1, warnings: [], skippedRoms: 0 });
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    for (const filename of filenames) {
      assert.ok(xml.includes(`<path>./${filename}</path>`));
    }
    assert.deepEqual(await readdir(path.join(dst, 'roms', 'nes')), ['gamelist.xml']);
    assert.deepEqual(await exporter.execute(optionsForExport), { copied: 0, warnings: [], skippedRoms: 0 });
  }));

test('export uses effective per-ROM metadata system rather than scanner system', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Unidentified.zip'), 'data');
    const game = entry(src, 'Unidentified.zip', 'Needs identification');
    game.system = 'Super Nintendo'; // Effective system returned by the SQLite library browser.
    game.metadata = { ...game.metadata!, systemOverride: 'Super Nintendo' };
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([game])),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exporter.execute(options(dst));
    assert.equal(receipt.warnings?.length, 0);
    await assert.rejects(readFile(path.join(dst, 'roms', 'snes', 'Unidentified.zip')));
    assert.match(await readFile(path.join(dst, 'roms', 'snes', 'gamelist.xml'), 'utf8'), /Unidentified.zip/);
  }));

test('export skips unmapped games and writes gamelist only for mapped ROMs', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Ready.zip'), 'ready');
    await writeFile(path.join(src, 'Unmapped.zip'), 'unknown');
    const lib = library([entry(src, 'Ready.zip'), entry(src, 'Unmapped.zip', 'Needs identification')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(src, 'artwork'))
    );
    const receipt = await exporter.execute(options(dst));
    assert.equal(receipt.copied, 1);
    assert.equal(receipt.skippedRoms, 1);
    assert.ok(receipt.warnings?.some((w) => w.includes('Unmapped system')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.match(xml, /Ready.zip/);
    assert.doesNotMatch(xml, /Unmapped.zip/);
    await assert.rejects(readFile(path.join(dst, 'roms', 'nes', 'Unmapped.zip')));
    assert.equal(await readFile(path.join(src, 'Unmapped.zip'), 'utf8'), 'unknown');
  }));

test('skipped duplicate names are excluded from gamelist', async () =>
  fixture(async (root, src, dst) => {
    const other = path.join(root, 'other');
    await mkdir(other);
    await writeFile(path.join(src, 'Same.zip'), 'first');
    await writeFile(path.join(other, 'Same.zip'), 'second');
    const lib = library([entry(src, 'Same.zip'), entry(other, 'Same.zip')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(root, 'artwork'))
    );
    const receipt = await exporter.execute(options(dst));
    assert.ok(receipt.warnings?.some((w) => w.includes('Filename collision')));
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.equal((xml.match(/<game>/g) ?? []).length, 1);
  }));

test('when all systems are unmapped there is nothing to export', async () =>
  fixture(async (_, src, dst) => {
    await writeFile(path.join(src, 'Unmapped.zip'), 'data');
    const lib = library([entry(src, 'Unmapped.zip', 'Needs identification')]);
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(lib),
      createTestImageCache(path.join(src, 'artwork'))
    );
    await assert.rejects(exporter.execute(options(dst)), /No exportable ROMs/);
  }));

test('gamelist writes still reject reserved destination directory names', async () =>
  fixture(async (root, src, dst) => {
    await writeFile(path.join(src, 'Game.zip'), 'data');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library([entry(src, 'Game.zip')])),
      createTestImageCache(path.join(root, 'artwork'))
    );
    await assert.rejects(
      exporter.execute({ ...options(dst), overrides: { 'Nintendo Entertainment System': 'con' } }),
      /Invalid export destination path/
    );
  }));

test('export preserves stored ROM filenames regardless of archive format', async () =>
  fixture(async (_, src, dst) => {
    const names = ['Game.7Z', 'Game.rar', 'Game & More.zip'];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(library(names.map((name) => entry(src, name)))),
      createTestImageCache(path.join(src, 'artwork'))
    );
    assert.deepEqual(await exporter.execute(options(dst)), { copied: 1, warnings: [], skippedRoms: 0 });
    const xml = await readFile(path.join(dst, 'roms', 'nes', 'gamelist.xml'), 'utf8');
    assert.ok(xml.includes('<path>./Game.7Z</path>'));
    assert.ok(xml.includes('<path>./Game.rar</path>'));
    assert.ok(xml.includes('<path>./Game &amp; More.zip</path>'));
    assert.deepEqual(await readdir(src), []);
  }));

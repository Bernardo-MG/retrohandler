import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withTestDirectory } from '../helpers/test-directory';
import { exportConfiguration, retroPieExportService } from '../helpers/export-configuration';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';
import { createTestImageCache } from '../helpers/image-cache';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';

const game = (source: string, name = 'Game.zip'): LibraryEntry => ({
  id: name,
  name,
  source,
  folder: source,
  filename: name,
  systemId: 'nes',
  sourceSystemId: 'nes',
  bytes: 4,
  metadata: {
    romId: name,
    title: 'New & <Title>',
    description: 'New description',
    released: '1992',
    developer: '',
    publisher: '',
    genre: '',
    provider: 'manual',
    providerId: null,
    providerSlug: null,
    artworkId: null
  }
});
const library = (items: LibraryEntry[]): ExportLibrary => ({
  queryLibrary: async (q) => ({ items: items.slice(q.offset, q.offset + q.limit), total: items.length })
});
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<gameList>${body}</gameList>\n`;
const oldGame = (rom = './Game.zip') =>
  `<game id="42"><path>${rom}</path><name>Old name</name><favorite>true</favorite><playcount>8</playcount><lastplayed>20260101T000000</lastplayed><genre>Old genre</genre><image>./images/old.png</image></game>`;
const unrelated =
  '<game><path>./Other.zip</path><name>Other &amp; game</name><desc><![CDATA[Unrelated <game> & text]]></desc></game>';
const folder = '<folder><path>./extras</path><name>Extras</name></folder>';

async function fixture(
  fn: (f: {
    root: string;
    source: string;
    destination: string;
    system: string;
    xml: string;
    cache: string;
    entry: LibraryEntry;
    options: ExportOptions;
  }) => Promise<void>
) {
  await withTestDirectory('retrohandler-merge-', async (root) => {
    const source = path.join(root, 'source');
    const destination = path.join(root, 'destination');
    const system = path.join(destination, 'roms', 'nes');
    const cache = path.join(root, 'cache');
    await mkdir(source);
    await mkdir(system, { recursive: true });
    await writeFile(path.join(source, 'Game.zip'), 'data');
    await fn({
      root,
      source,
      destination,
      system,
      xml: path.join(system, 'gamelist.xml'),
      cache,
      entry: game(source),
      options: {
        destination,
        systemId: null,
        includeArtwork: false,
        overrides: {}
      }
    });
  });
}

test('merges matching metadata, preserves unrelated records and old statistics, and backs up exact bytes', async () =>
  fixture(async (f) => {
    const original = Buffer.from(
      '\ufeff' + doc('\n<!-- keep this -->\n' + oldGame() + '\n' + unrelated + folder).replace(/\n/g, '\r\n')
    );
    await writeFile(f.xml, original);
    await writeFile(path.join(f.system, 'Game.zip'), 'existing ROM');
    await writeFile(path.join(f.source, 'New.zip'), 'data');
    const lib = library([f.entry, game(f.source, 'New.zip')]);
    const service = retroPieExportService(
      new ExportInputPreparer(lib, { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );

    assert.deepEqual(await readFile(f.xml), original);
    assert.deepEqual((await readdir(f.system)).sort(), ['Game.zip', 'gamelist.xml']);
    const receipt = await exportConfiguration(service, f.options);
    assert.equal(receipt.copied, 1);
    assert.equal(receipt.backups?.length, 1);
    assert.match(receipt.backups![0], /^roms\/nes\/gamelist\.xml\.retrohandler-[a-f0-9-]+\.bak$/);
    assert.deepEqual(await readFile(path.join(f.destination, receipt.backups![0])), original);
    const merged = await readFile(f.xml, 'utf8');
    assert.ok(merged.startsWith('\ufeff'));
    assert.match(merged, /<game id="42"><path>\.\/Game.zip<\/path><name>New &amp; &lt;Title&gt;<\/name>/);
    assert.match(
      merged,
      /<favorite>true<\/favorite><playcount>8<\/playcount><lastplayed>20260101T000000<\/lastplayed>/
    );
    assert.match(merged, /<genre>Old genre<\/genre><image>\.\/images\/old.png<\/image>/);
    assert.match(merged, /<releasedate>19920101T000000<\/releasedate>/);
    assert.ok(merged.includes(unrelated));
    assert.ok(merged.includes(folder));
    assert.ok(merged.includes('<!-- keep this -->'));
    assert.match(merged, /<path>\.\/New.zip<\/path>/);
    assert.equal((merged.match(/<path>\.\/Game.zip<\/path>/g) ?? []).length, 1);
    assert.equal(await readFile(path.join(f.system, 'Game.zip'), 'utf8'), 'existing ROM');
    await assert.rejects(readFile(path.join(f.system, 'New.zip')));
    assert.equal(await readFile(path.join(f.source, 'Game.zip'), 'utf8'), 'data');
    // An unchanged repeat is a no-op, not another backup or duplicate entry.

    assert.deepEqual(await exportConfiguration(service, f.options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
    assert.equal(await readFile(f.xml, 'utf8'), merged);
    assert.equal((await readdir(f.system)).filter((p) => p.endsWith('.bak')).length, 1);
  }));

test('existing scraped title and missing metadata survive when local metadata is empty', async () =>
  fixture(async (f) => {
    f.entry.metadata = null;
    await writeFile(f.xml, doc(oldGame()));
    const service = retroPieExportService(
      new ExportInputPreparer(library([f.entry]), { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );

    assert.deepEqual(await exportConfiguration(service, f.options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
    assert.equal(await readFile(f.xml, 'utf8'), doc(oldGame()));
  }));

test('standard absolute paths and XML entities match without changing the existing path', () => {
  const gamelist = new RetroPieGameList('nes');
  const entry = game('', 'A&B.zip');
  entry.metadata!.title = 'New name';
  for (const reference of ['~/RetroPie/roms/nes/A&#38;B.zip', '/home/pi/RetroPie/roms/nes/A&#38;B.zip']) {
    const merged = gamelist.generateOrMerge([{ entry, image: null }], doc(oldGame(reference)));
    assert.ok(merged.includes(`<path>${reference.replace('&#38;', '&amp;')}</path><name>New name</name>`));
    assert.equal((merged.match(/<game\b/g) ?? []).length, 1);
  }
});

test('gamelist normalization rejects conflicting unsupported references and preserves nested games', () => {
  const gamelist = new RetroPieGameList('custom');
  const games = [{ entry: game(''), image: null }];
  for (const reference of [
    '/home/pi/RetroPie/roms/nes/Game.zip',
    '../Game.zip',
    'C:/Game.zip',
    'nested\\Game.zip',
    '/Game.zip',
    '~other/Game.zip'
  ]) {
    assert.throws(
      () => gamelist.generateOrMerge(games, doc(oldGame(reference))),
      /Unmapped existing ROM path may conflict/
    );
  }
  for (const reference of ['./Game.zip', 'Game.zip', '~/RetroPie/roms/custom/Game.zip']) {
    const merged = gamelist.generateOrMerge(games, doc(oldGame(reference)));
    assert.equal((merged.match(/<game\b/g) ?? []).length, 1);
  }
  const nested = gamelist.generateOrMerge(games, doc(oldGame('./nested/Game.zip')));
  assert.ok(nested.includes('<path>./nested/Game.zip</path>'));
  assert.ok(nested.includes('<path>./Game.zip</path>'));
  assert.equal((nested.match(/<game\b/g) ?? []).length, 2);
});

test('supports a self-closing empty gamelist, comments and empty metadata elements', () => {
  const gamelist = new RetroPieGameList('nes');
  const entry = game('');
  entry.metadata!.title = 'New';
  const games = [{ entry, image: null }];
  const filled = gamelist.generateOrMerge(games, '<?xml version="1.0"?><gameList />\n');
  assert.match(filled, /<gameList>[\s\S]*<path>\.\/Game.zip<\/path>[\s\S]*<\/gameList>/);
  const existing = doc('<!----><game><path>Game.zip</path><name /></game>');
  const merged = gamelist.generateOrMerge(games, existing);
  assert.ok(merged.includes('<!---->'));
  assert.match(merged, /<name>New<\/name>/);
});

test('malformed, unsupported and ambiguous existing XML block writes', async () =>
  fixture(async (f) => {
    const bad = [
      '<gameList><game><path>./Game.zip</path></gameList>',
      '<!DOCTYPE gameList [<!ENTITY x SYSTEM "file:///tmp/no">]><gameList/>',
      doc('<game><path>./Game.zip</path><name>bad & value</name></game>'),
      doc('<game><path>./Game.zip</path><desc><nested>data</nested></desc></game>'),
      doc(oldGame() + oldGame('Game.zip')),
      doc(oldGame('./game.zip')),
      doc(oldGame('/custom/roms/Game.zip')),
      doc('<folder><path>./Game.zip</path></folder>'),
      doc('<game><path>./Game.zip</path><name>one</name><name>two</name></game>'),
      '<?xml version="1.0" encoding="ISO-8859-1"?><gameList/>'
    ];
    for (const xml of bad) {
      await writeFile(f.xml, xml);
      const lib = library([f.entry]);
      const service = retroPieExportService(
        new ExportInputPreparer(lib, { listRomSources: () => [] }),
        createTestImageCache(f.cache)
      );

      await assert.rejects(
        exportConfiguration(service, f.options),
        /Malformed|unsupported|Ambiguous|Unmapped existing/
      );
      assert.equal(await readFile(f.xml, 'utf8'), xml);
      assert.deepEqual(await readdir(f.system), ['gamelist.xml']);
    }
  }));

test('direct export merges current destination metadata and backs up the latest XML', async () =>
  fixture(async (f) => {
    await writeFile(f.xml, doc(oldGame()));
    const service = retroPieExportService(
      new ExportInputPreparer(library([f.entry]), { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );
    const changed = doc(oldGame().replace('Old name', 'New name'));
    await writeFile(f.xml, changed);
    const receipt = await exportConfiguration(service, f.options);
    assert.equal(receipt.copied, 1);
    assert.equal(receipt.backups?.length, 1);
    assert.equal(await readFile(path.join(f.destination, receipt.backups![0]), 'utf8'), changed);
  }));

test('artwork is copied once and subsequent identical images are reused', async () =>
  fixture(async (f) => {
    const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const id = await createTestImageCache(f.cache).store(image);
    f.entry.metadata!.artworkId = id;
    f.options.includeArtwork = true;
    const second = game(f.source, 'Second.zip');
    second.metadata!.artworkId = id;
    const lib = library([f.entry, second]);
    const cache = createTestImageCache(f.cache);
    let reads = 0;
    const service = retroPieExportService(new ExportInputPreparer(lib, { listRomSources: () => [] }), {
      maxImageBytes: cache.maxImageBytes,
      read: (artworkId) => {
        reads++;
        return cache.read(artworkId);
      }
    });

    assert.deepEqual(await exportConfiguration(service, f.options), {
      copied: 2,
      warnings: [],
      skippedRoms: 0
    });
    const target = path.join(f.system, 'images', id);
    assert.deepEqual(await readFile(target), image);
    const xml = await readFile(f.xml, 'utf8');
    assert.equal(xml.split(`<image>./images/${id}</image>`).length - 1, 2);
    assert.equal(reads, 1);

    assert.deepEqual(await exportConfiguration(service, f.options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
    assert.equal(reads, 2);
    // A same-length but different destination file is a conflict, not a reuse.
    const different = Buffer.from(image);
    different[different.length - 1] = 4;
    await writeFile(target, different);

    await assert.rejects(exportConfiguration(service, f.options), /Existing artwork differs/);
    assert.deepEqual(await readFile(target), different);
  }));

test(
  'linked gamelists and redirected system directories are never written',
  {
    skip: process.platform === 'win32' ? 'Windows symlink creation may require developer mode' : false
  },
  async () =>
    fixture(async (f) => {
      const outside = path.join(f.root, 'outside');
      await mkdir(outside);
      const external = path.join(outside, 'gamelist.xml');
      await writeFile(external, doc(oldGame()));
      await symlink(external, f.xml);
      const lib = library([f.entry]);
      const service = retroPieExportService(
        new ExportInputPreparer(lib, { listRomSources: () => [] }),
        createTestImageCache(f.cache)
      );

      await assert.rejects(exportConfiguration(service, f.options), /Unsafe or oversized file/);
      await rm(f.xml);
      await rm(f.system, { recursive: true });
      await symlink(outside, f.system, 'dir');

      await assert.rejects(exportConfiguration(service, f.options), /Directory redirected/);
      assert.equal(await readFile(external, 'utf8'), doc(oldGame()));
      assert.deepEqual(await readdir(outside), ['gamelist.xml']);
    })
);

test('offline catalogue ROMs remain referenced and omitted artwork is not a skipped game', async () =>
  fixture(async (f) => {
    f.entry.metadata!.artworkId = 'a'.repeat(64) + '.png';
    f.options.includeArtwork = true;
    const missing = game(f.source, 'Missing.zip');
    missing.metadata!.artworkId = f.entry.metadata!.artworkId;
    const service = retroPieExportService(
      new ExportInputPreparer(library([f.entry, missing]), { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );

    const receipt = await exportConfiguration(service, f.options);
    assert.equal(receipt.skippedRoms, 0);
    assert.equal(receipt.warnings?.length, 1);
    assert.match(await readFile(f.xml, 'utf8'), /Missing\.zip/);
    await assert.rejects(readFile(path.join(f.source, 'Missing.zip')));
  }));

test('invalid XML in a later system preserves the earlier completed system', async () =>
  fixture(async (f) => {
    const later = game(f.source, 'Later.sfc');
    later.systemId = 'snes';
    const target = path.join(f.destination, 'roms', 'snes', 'gamelist.xml');
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, '<invalid>');
    const service = retroPieExportService(
      new ExportInputPreparer(library([f.entry, later]), { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );
    await assert.rejects(exportConfiguration(service, f.options), /Malformed or unsupported gamelist XML/);
    assert.match(await readFile(f.xml, 'utf8'), /<gameList>/);
    assert.equal(await readFile(target, 'utf8'), '<invalid>');
  }));

test('invalid UTF-8 in existing gamelist prevents export without changing its bytes', async () =>
  fixture(async (f) => {
    const invalid = Buffer.concat([
      Buffer.from('<gameList><!--'),
      Buffer.from([0xff]),
      Buffer.from('--></gameList>')
    ]);
    await writeFile(f.xml, invalid);
    const service = retroPieExportService(
      new ExportInputPreparer(library([f.entry]), { listRomSources: () => [] }),
      createTestImageCache(f.cache)
    );
    await assert.rejects(exportConfiguration(service, f.options), /UTF-8/i);
    assert.deepEqual(await readFile(f.xml), invalid);
    assert.deepEqual(await readdir(f.system), ['gamelist.xml']);
  }));

import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { CollectionExportEntry } from '../../src/main/contracts/collection-export';
import { ExportInputPreparer, ExportService } from '../../src/main/plugins/export';
import { RetroPie } from '../../src/main/plugins/implementations/retropie';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';
import { createTestImageCache } from '../helpers/image-cache';
import { withTestDirectory } from '../helpers/test-directory';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);
const MISSING = `${'a'.repeat(64)}.png`;

function release(root: string, entryName: string, systemId = 'psx'): CollectionExportEntry {
  return {
    id: `${systemId}/${entryName}`,
    gameId: 1,
    systemId,
    title: 'Logical & <Title>',
    version: 'Rev 1',
    path: root,
    entryName,
    files: [{ relativePath: '.', filename: entryName }],
    metadata: {
      description: 'Description & details',
      releaseDate: '1997-03',
      maxPlayers: 2,
      genreNames: ['Action', 'Role-playing'],
      developers: ['Studio A', 'Studio B'],
      publishers: ['Publisher']
    },
    artworks: []
  };
}

test('export emits a single record for a multi-disc release, archive and directory without copying ROMs', () =>
  withTestDirectory('rh-collection-retropie-', async (root) => {
    const source = path.join(root, 'roms');
    const destination = path.join(root, 'export');
    await mkdir(path.join(source, 'Disc 1'), { recursive: true });
    await mkdir(path.join(source, 'Doom'));
    await writeFile(path.join(source, 'Game.m3u'), 'Disc 1/disc.cue');
    await writeFile(path.join(source, 'Disc 1', 'disc.cue'), 'FILE "track.bin" BINARY');
    await writeFile(path.join(source, 'Disc 1', 'track.bin'), 'track');
    await writeFile(path.join(source, 'Doom', 'DOOM.EXE'), 'program');
    const playlist = release(source, 'Game.m3u');
    playlist.files = [
      ...playlist.files,
      { relativePath: 'Disc 1', filename: 'disc.cue' },
      { relativePath: 'Disc 1', filename: 'track.bin' }
    ];
    const folder = release(source, 'Doom', 'dos');
    folder.files = [{ relativePath: 'Doom', filename: 'DOOM.EXE' }];
    const archive = release(path.join(root, 'offline'), 'Game.zip', 'snes');
    const cache = createTestImageCache(path.join(root, 'cache'));
    const cover = await cache.store(PNG);
    playlist.artworks = [
      { type: 'boxart', filename: MISSING },
      { type: 'screenshot', filename: cover },
      { type: 'logo', filename: cover }
    ];
    const library = {
      selectExportEntries: () => [playlist, folder, archive],
      protectedRoots: () => [source, archive.path]
    };
    const plugin = new RetroPie(cache);
    const service = new ExportService(new ExportInputPreparer(library, library), plugin, plugin);
    const review = await service.prepare({
      systemId: null,
      destination,
      includeArtwork: true,
      overrides: {}
    });
    const receipt = await service.execute(service.plan(review, {}));
    assert.equal(receipt.copied, 4);
    assert.deepEqual(receipt.warnings, [`Cached artwork unavailable: ${MISSING}`]);
    const psx = path.join(destination, 'roms', 'psx');
    const xml = await readFile(path.join(psx, 'gamelist.xml'), 'utf8');
    assert.equal(xml.match(/<game>/g)?.length, 1);
    assert.match(xml, /<path>\.\/Game\.m3u<\/path>/);
    assert.match(xml, /<name>Logical &amp; &lt;Title&gt;<\/name>/);
    assert.match(xml, /<desc>Description &amp; details<\/desc>/);
    assert.match(xml, /<releasedate>19970301T000000<\/releasedate>/);
    assert.match(xml, /<players>2<\/players>/);
    assert.match(xml, /<genre>Action, Role-playing<\/genre>/);
    assert.match(xml, /<developer>Studio A, Studio B<\/developer>/);
    assert.ok(xml.includes(`<image>./images/${cover}</image>`));
    assert.ok(xml.includes(`<marquee>./images/${cover}</marquee>`));
    assert.deepEqual(await readdir(path.join(psx, 'images')), [cover]);
    assert.match(
      await readFile(path.join(destination, 'roms', 'pc', 'gamelist.xml'), 'utf8'),
      /<folder>\s*<path>\.\/Doom<\/path>/
    );
    assert.match(
      await readFile(path.join(destination, 'roms', 'snes', 'gamelist.xml'), 'utf8'),
      /<path>\.\/Game\.zip<\/path>/
    );
    await assert.rejects(stat(path.join(psx, 'Game.m3u')), { code: 'ENOENT' });
    await assert.rejects(stat(path.join(psx, 'Disc 1')), { code: 'ENOENT' });
    await assert.rejects(stat(path.join(destination, 'roms', 'pc', 'Doom')), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(source, 'Disc 1', 'track.bin'), 'utf8'), 'track');
  }));

test('folder records merge by normalized path and keep unrelated metadata', () => {
  const folder = release(path.resolve('offline'), 'Doom', 'dos');
  folder.files = [{ relativePath: 'Doom', filename: 'DOOM.EXE' }];
  const gamelist = new RetroPieGameList('pc');
  const old =
    '<gameList><folder><path>./Doom/</path><name>Previous</name><favorite>true</favorite></folder><game><path>./other.sh</path><name>Other</name></game></gameList>';
  const games = [{ entry: folder, image: null }];
  const xml = gamelist.merge(games, old);
  assert.equal(xml.match(/<folder>/g)?.length, 1);
  assert.match(xml, /<name>Logical &amp; &lt;Title&gt;<\/name>/);
  assert.match(xml, /<favorite>true<\/favorite>/);
  assert.match(xml, /<name>Other<\/name>/);
  assert.equal(gamelist.merge(games, xml), xml);
  assert.throws(() => gamelist.merge(games, old.replaceAll('folder', 'game')), /Ambiguous existing ROM path/);
});

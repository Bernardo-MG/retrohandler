import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { RomExportEntry } from '../../src/main/plugins/capabilities';
import { ExportInputPreparer, ExportService } from '../../src/main/export';
import { RetroPie } from '../../src/main/plugins/implementations/retropie';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';
import { createTestImageCache } from '../helpers/image-cache';
import { withTestDirectory } from '../helpers/test-directory';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);
const MISSING = `${'a'.repeat(64)}.png`;

function release(root: string, entryName: string, systemId = 'psx'): RomExportEntry {
  return {
    id: `${systemId}-${entryName}`,
    systemId,
    title: 'Logical & <Title>',
    path: root,
    entryPoints: [{ id: 1, romId: `${systemId}-${entryName}`, relativePath: entryName, label: null }],
    disks: [],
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

test('export emits a single record for a multi-disc release, archive and executable without copying ROMs', () =>
  withTestDirectory('rh-library-retropie-', async (root) => {
    const source = path.join(root, 'roms');
    const destination = path.join(root, 'export');
    await mkdir(path.join(source, 'Disc 1'), { recursive: true });
    await mkdir(path.join(source, 'Doom'));
    await writeFile(path.join(source, 'Game.m3u'), 'Disc 1/disc.cue');
    await writeFile(path.join(source, 'Disc 1', 'disc.cue'), 'FILE "track.bin" BINARY');
    await writeFile(path.join(source, 'Disc 1', 'track.bin'), 'track');
    await writeFile(path.join(source, 'Doom', 'DOOM.EXE'), 'program');
    const playlist = release(source, 'Game.m3u');
    playlist.id = 'multi-disc';
    playlist.entryPoints = [];
    playlist.disks = [
      { id: 2, romId: playlist.id, relativePath: 'Disc2.chd', number: 2, side: null, label: null, order: 2 },
      {
        id: 1,
        romId: playlist.id,
        relativePath: 'Disc 1/disc.cue',
        number: 1,
        side: null,
        label: null,
        order: 1
      }
    ];
    const folder = release(source, 'Doom', 'dos');
    folder.entryPoints = [{ id: 1, romId: folder.id, relativePath: 'Doom/DOOM.EXE', label: null }];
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
    assert.equal(receipt.copied, 5);
    assert.deepEqual(receipt.warnings, [`Cached artwork unavailable: ${MISSING}`]);
    const psx = path.join(destination, 'roms', 'psx');
    const xml = await readFile(path.join(psx, 'gamelist.xml'), 'utf8');
    assert.equal(xml.match(/<game>/g)?.length, 1);
    assert.match(xml, /<path>\.\/multi-disc\.m3u<\/path>/);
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
      /<game>\s*<path>\.\/Doom\/DOOM\.EXE<\/path>/
    );
    assert.match(
      await readFile(path.join(destination, 'roms', 'snes', 'gamelist.xml'), 'utf8'),
      /<path>\.\/Game\.zip<\/path>/
    );
    assert.equal(await readFile(path.join(psx, 'multi-disc.m3u'), 'utf8'), 'Disc 1/disc.cue\nDisc2.chd\n');
    await assert.rejects(stat(path.join(psx, 'Disc 1')), { code: 'ENOENT' });
    await assert.rejects(stat(path.join(destination, 'roms', 'pc', 'Doom')), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(source, 'Disc 1', 'track.bin'), 'utf8'), 'track');
  }));

test('executable records merge by normalized path and keep unrelated metadata', () => {
  const folder = release(path.resolve('offline'), 'Doom', 'dos');
  folder.entryPoints = [{ id: 1, romId: folder.id, relativePath: 'Doom/DOOM.EXE', label: null }];
  const gamelist = new RetroPieGameList('pc');
  const old =
    '<gameList><game><path>./Doom/DOOM.EXE</path><name>Previous</name><favorite>true</favorite></game><game><path>./other.sh</path><name>Other</name></game></gameList>';
  const games = [{ entry: folder, image: null }];
  const xml = gamelist.merge(games, old);
  assert.equal(xml.match(/<game>/g)?.length, 2);
  assert.match(xml, /<name>Logical &amp; &lt;Title&gt;<\/name>/);
  assert.match(xml, /<favorite>true<\/favorite>/);
  assert.match(xml, /<name>Other<\/name>/);
  assert.equal(gamelist.merge(games, xml), xml);
  assert.throws(
    () => gamelist.merge(games, old.replaceAll('game>', 'folder>')),
    /Ambiguous existing ROM path/
  );
});

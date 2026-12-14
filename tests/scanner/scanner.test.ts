import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, realpath, rm, writeFile, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { RomScanner } from '../../src/main/scanner';
import { titleFromName } from '../../src/main/scanner/naming';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

const scanner = new RomScanner();
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function romSource() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-test-'));
  roots.push(root);
  return realpath(root);
}

test('scan indexes only ROMs for the selected system and assigns archives to it', async () => {
  const root = await romSource();
  const folder = path.join(root, 'snes');
  await mkdir(folder);
  for (const filename of ['anything.gb', 'example.GBA', 'example.zip']) {
    await writeFile(path.join(folder, filename), 'rom');
  }
  const result = await scanner.scan(root, 'gb');
  assert.equal(result.systemId, 'gb');
  assert.deepEqual(
    result.games.map((game) => [game.filename, game.systemId]),
    [
      ['anything.gb', 'gb'],
      ['example.zip', 'gb']
    ]
  );
  assert.equal(result.ignored, 1);
});

test('empty directories are associated with the selected system', async () => {
  const root = await romSource();
  const result = await scanner.scan(root, 'nes');
  assert.equal(result.systemId, 'nes');
  assert.deepEqual(result.games, []);
});

test('scans reject unknown systems', async () => {
  const root = await romSource();
  await assert.rejects(scanner.scan(root, 'unknown-system'), /Unknown system/);
});

test('a scanner uses the current catalogue for each scan', async () => {
  const root = await romSource();
  await writeFile(path.join(root, 'Game.nes'), 'rom');
  await writeFile(path.join(root, 'Game.custom'), 'rom');
  let catalogue = createDefaultSystemCatalogue();
  const scanner = new RomScanner(() => catalogue);
  assert.deepEqual(
    (await scanner.scan(root, 'nes')).games.map((game) => game.filename),
    ['Game.nes']
  );
  const definition = catalogue.snapshot();
  catalogue = new SystemCatalogue({
    ...definition,
    systems: definition.systems.map((system) =>
      system.id === 'nes' ? { ...system, extensions: ['.custom'] } : system
    )
  });
  assert.deepEqual(
    (await scanner.scan(root, 'nes')).games.map((game) => game.filename),
    ['Game.custom']
  );
});

test('provisional titles remove bracketed tags', () => {
  assert.equal(titleFromName('Super_Mario_(USA)_[!].nes'), 'Super Mario');
});

test('scan stores original filenames, absolute folders and stable source-scoped IDs', async () => {
  const root = await romSource();
  await mkdir(path.join(root, 'nes'));
  await writeFile(path.join(root, 'nes', 'Example (USA).nes'), Buffer.from([1, 2, 3]));
  await writeFile(path.join(root, 'nes', 'notes.txt'), 'ignore me');
  const result = await scanner.scan(root, 'nes');
  assert.equal(result.games.length, 1);
  assert.equal(result.ignored, 1);
  assert.equal(result.source, root);
  assert.ok(!Number.isNaN(Date.parse(result.scannedAt)));
  const game = result.games[0];
  const folder = path.join(root, 'nes');
  const filename = 'Example (USA).nes';
  assert.deepEqual(game, {
    id: createHash('sha256')
      .update(JSON.stringify([root, folder, filename]))
      .digest('hex'),
    name: 'Example',
    systemId: 'nes',
    folder,
    filename,
    bytes: 3
  });
});

test('scanner does not follow symbolic links', async () => {
  const root = await romSource();
  const outside = await romSource();
  await writeFile(path.join(outside, 'outside.nes'), 'content');
  try {
    await symlink(outside, path.join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    // Symlinks require privileges on some Windows configurations.
    if ((error as NodeJS.ErrnoException).code === 'EPERM') return;
    throw error;
  }
  const result = await scanner.scan(root, 'nes');
  assert.equal(result.games.length, 0);
});

test('scanner reports an invalid path', async () => {
  const root = await romSource();
  await assert.rejects(scanner.scan(path.join(root, 'missing'), 'nes'));
});

test('progress reports traversal', async () => {
  const root = await romSource();
  await mkdir(path.join(root, 'snes'));
  await writeFile(path.join(root, 'snes', 'Example.sfc'), 'rom');
  const progress: number[] = [];
  const result = await scanner.scan(root, 'snes', { onProgress: (p) => progress.push(p.filesVisited) });
  assert.equal(result.games.length, 1);
  assert.ok(progress.length > 0);
  assert.equal(progress.at(-1), 1);
  assert.deepEqual(result.warnings, []);
});

test('aborted scans stop before enumerating files', async () => {
  const root = await romSource();
  await writeFile(path.join(root, 'Game.nes'), 'rom');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(scanner.scan(root, 'nes', { signal: controller.signal }), { name: 'AbortError' });
});

test('progress callback can cancel a running scan', async () => {
  const root = await romSource();
  await writeFile(path.join(root, 'Game.nes'), 'rom');
  const controller = new AbortController();
  await assert.rejects(
    scanner.scan(root, 'nes', {
      signal: controller.signal,
      onProgress: () => controller.abort()
    }),
    { name: 'AbortError' }
  );
});

test('scanner ignores files outside the selected system formats', async () => {
  const root = await romSource();
  for (const filename of ['Game.txt', 'Game.png', 'Game.pdf', 'Game.xyz', 'Game.sfc', 'Game.nes']) {
    await writeFile(path.join(root, filename), 'rom');
  }
  const result = await scanner.scan(root, 'nes');
  assert.deepEqual(
    result.games.map((game) => path.extname(game.filename)),
    ['.nes']
  );
  assert.equal(result.ignored, 5);
});

test('cue sheets consolidate referenced BIN tracks but retain unrelated BIN files', async () => {
  const root = await romSource();
  await mkdir(path.join(root, 'psx'));
  await writeFile(
    path.join(root, 'psx', 'Game.cue'),
    'FILE "Game Track 01.bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Game Track 02.bin" BINARY\n  TRACK 02 AUDIO\n'
  );
  await writeFile(path.join(root, 'psx', 'Game Track 01.bin'), 'track');
  await writeFile(path.join(root, 'psx', 'Game Track 02.bin'), 'track');
  await writeFile(path.join(root, 'psx', 'Standalone.bin'), 'rom');
  const result = await scanner.scan(root, 'psx');
  assert.deepEqual(result.games.map((g) => path.extname(g.filename)).sort(), ['.bin', '.cue']);
  assert.equal(result.ignored, 2);
});

test('GDI descriptors consolidate referenced Dreamcast tracks', async () => {
  const root = await romSource();
  await mkdir(path.join(root, 'dreamcast'));
  await writeFile(
    path.join(root, 'dreamcast', 'Game.gdi'),
    '2\n1 0 4 2352 track01.bin 0\n2 450 4 2352 "track 02.bin" 0\n'
  );
  await writeFile(path.join(root, 'dreamcast', 'track01.bin'), 'track');
  await writeFile(path.join(root, 'dreamcast', 'track 02.bin'), 'track');
  const result = await scanner.scan(root, 'dreamcast');
  assert.equal(result.games.length, 1);
  assert.equal(path.extname(result.games[0].filename), '.gdi');
});

test('unreadable descriptor is reported without stopping inventory', async () => {
  const root = await romSource();
  await writeFile(path.join(root, 'Bad.cue'), Buffer.alloc(1024 * 1024 + 1));
  await writeFile(path.join(root, 'Good.chd'), 'rom');
  const result = await scanner.scan(root, 'psx');
  assert.equal(result.games.length, 2);
  assert.equal(result.warnings?.length, 1);
  assert.match(result.warnings![0].message, /exceeds 1 MiB/);
});

test('cancellation at the final progress notification rejects the scan', async () => {
  const root = await romSource();
  await writeFile(path.join(root, 'Game.nes'), 'rom');
  const controller = new AbortController();
  let reports = 0;
  await assert.rejects(
    scanner.scan(root, 'nes', {
      signal: controller.signal,
      onProgress: (progress) => {
        if (progress.gamesFound === 1 && ++reports === 2) controller.abort();
      }
    }),
    { name: 'AbortError' }
  );
});

test('hidden directories are skipped and depth limits produce warnings', async () => {
  const root = await romSource();
  await mkdir(path.join(root, '.hidden'));
  await writeFile(path.join(root, '.hidden', 'Hidden.nes'), 'rom');
  let nested = root;
  for (let depth = 0; depth < 16; depth++) {
    nested = path.join(nested, 'child');
    await mkdir(nested);
  }
  await writeFile(path.join(nested, 'TooDeep.nes'), 'rom');
  const result = await scanner.scan(root, 'nes');
  assert.equal(result.games.length, 0);
  assert.equal(result.warnings?.length, 1);
  assert.match(result.warnings![0].message, /Maximum scan depth/);
});

test('descriptor references cannot suppress tracks in another directory', async () => {
  const root = await romSource();
  await mkdir(path.join(root, 'sub'));
  await writeFile(path.join(root, 'Game.cue'), 'FILE "sub/track.bin" BINARY\nFILE "sub\\track.bin" BINARY\n');
  await writeFile(path.join(root, 'sub', 'track.bin'), 'rom');
  const result = await scanner.scan(root, 'psx');
  assert.equal(result.games.length, 2);
});

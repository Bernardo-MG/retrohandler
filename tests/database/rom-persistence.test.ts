import assert from 'node:assert/strict';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { RomScanner } from '../../src/main/scanning';
import { RomScanService } from '../../src/main/scanning/rom-scan-service';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

async function withLibrary<T>(
  run: (repository: SqliteRomRepository, executor: QueryExecutor) => T | Promise<T>
): Promise<T> {
  const registry = new SqlQueryRegistry();
  const database = path.resolve(__dirname, '../../src/main/database');
  registry.load('librarySchema', path.join(database, 'schema/library.sql'));
  registry.load('rom', path.join(database, 'queries/rom.sql'));
  registry.load('identification', path.join(database, 'queries/identification.sql'));
  registry.load('company', path.join(database, 'queries/company.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.transaction(() => {
      executor.executeBatch('librarySchema.create');
      executor.setUserVersion(1);
    });
    return await run(new SqliteRomRepository(executor), executor);
  } finally {
    handle.close();
  }
}

test('library schema contains the 21 v1 tables with valid foreign keys', async () => {
  await withLibrary((_repository, executor) => {
    const tables = executor.findAll<{ name: string }>({
      sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name"
    });
    assert.deepEqual(
      tables.map(({ name }) => name),
      [
        'companies',
        'dat_entries',
        'dat_fingerprints',
        'dat_games',
        'dat_sets',
        'games',
        'genres',
        'languages',
        'regions',
        'rom_artworks',
        'rom_contents',
        'rom_dat_matches',
        'rom_developers',
        'rom_files',
        'rom_fingerprints',
        'rom_genres',
        'rom_languages',
        'rom_metadata',
        'rom_publishers',
        'rom_regions',
        'roms'
      ]
    );
    assert.equal(
      executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version,
      1
    );
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  });
});

test('register a folder release with relative file paths and preserve its identity on rediscovery', () =>
  withTestDirectory('library-', async (root) => {
    const folder = path.join(root, 'Doom');
    const data = path.join(folder, 'DATA');
    await mkdir(data, { recursive: true });
    const executable = path.join(folder, 'DOOM.EXE');
    const level = path.join(data, 'LEVEL.DAT');
    await writeFile(executable, 'exe');
    await writeFile(level, 'level');
    await withLibrary((repository, executor) => {
      const discovery = {
        path: root,
        entryName: 'Doom',
        title: 'Doom',
        systemId: 'dos',
        files: [executable, level]
      };
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      assert.match(rom.id, /^[0-9a-f-]{36}$/);
      assert.deepEqual(
        repository.filesForRom(rom.id).map((file) => [file.relativePath, file.filename]),
        [
          ['Doom', 'DOOM.EXE'],
          [path.join('Doom', 'DATA'), 'LEVEL.DAT']
        ]
      );
      executor.execute(
        { sql: 'UPDATE roms SET title = ?, system_id = ? WHERE id = ?' },
        'My Doom',
        'pc',
        rom.id
      );
      const [again] = repository.register([discovery]).map((rom) => rom.toData());
      assert.equal(again.id, rom.id);
      assert.equal(again.title, 'My Doom');
      assert.equal(again.systemId, 'pc');
      assert.equal(repository.filesForRom(rom.id).length, 2);
    });
  }));

test('register only valid normalized ROM titles and reject invalid batches atomically', () =>
  withTestDirectory('library-', async (root) => {
    const file = path.join(root, 'game.nes');
    await writeFile(file, 'data');
    await withLibrary((repository, executor) => {
      const discovery = {
        path: root,
        entryName: 'game.nes',
        title: '  Game  ',
        systemId: 'nes',
        files: [file]
      };
      for (const title of ['   ', 'Game\0Title']) {
        assert.throws(() => repository.register([discovery, { ...discovery, title }]), /Invalid/);
        assert.equal(
          executor.findRequired<{ total: number }>({ sql: 'SELECT count(*) AS total FROM roms' }).total,
          0
        );
      }
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      assert.equal(rom.title, 'Game');
    });
  }));

test('reject overlapping physical file ownership atomically', () =>
  withTestDirectory('library-', async (root) => {
    const folder = path.join(root, 'Game');
    await mkdir(folder);
    const file = path.join(folder, 'game.bin');
    await writeFile(file, 'data');
    await withLibrary((repository, executor) => {
      const directory = { path: root, entryName: 'Game', title: 'Game', systemId: 'dos', files: [file] };
      const standalone = {
        path: folder,
        entryName: 'game.bin',
        title: 'Game',
        systemId: 'psx',
        files: [file]
      };
      assert.throws(() => repository.register([directory, standalone]), /already belongs/);
      assert.equal(
        executor.findRequired<{ total: number }>({ sql: 'SELECT count(*) AS total FROM roms' }).total,
        0
      );
      const [rom] = repository.register([standalone]).map((rom) => rom.toData());
      assert.equal(repository.filesForRom(rom.id)[0].relativePath, '.');
    });
  }));

test('reject a physical file outside a directory release boundary', () =>
  withTestDirectory('library-', async (root) => {
    const folder = path.join(root, 'Game');
    await mkdir(folder);
    const outside = path.join(root, 'outside.bin');
    await writeFile(outside, 'data');
    await withLibrary((repository) => {
      assert.throws(
        () =>
          repository.register([
            { path: root, entryName: 'Game', title: 'Game', systemId: 'dos', files: [outside] }
          ]),
        /outside the ROM boundary/
      );
    });
  }));

test('file changes invalidate contents and fingerprints and reset inspection status', () =>
  withTestDirectory('library-', async (root) => {
    const file = path.join(root, 'game.bin');
    await writeFile(file, 'old');
    const discovery = { path: root, entryName: 'game.bin', title: 'Game', systemId: 'psx', files: [file] };
    await withLibrary(async (repository, executor) => {
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      const [physical] = repository.filesForRom(rom.id);
      executor.execute(
        { sql: "UPDATE rom_files SET inspection_status = 'inspected' WHERE id = ?" },
        physical.id
      );
      executor.execute(
        { sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, ?, 3)' },
        physical.id
      );
      executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
      await writeFile(file, 'new contents');
      repository.register([discovery]);
      const [updated] = repository.filesForRom(rom.id);
      assert.equal(updated.id, physical.id);
      assert.equal(updated.bytes, 12);
      assert.equal(updated.inspectionStatus, 'pending');
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_contents' }), []);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }), []);
    });
  }));

test('removing a ROM removes its fingerprints and DAT matches but preserves the catalogue', async () => {
  await withLibrary((_repository, executor) => {
    executor.execute({
      sql: "INSERT INTO roms (id, system_id, title, path, entry_name) VALUES ('r', 'nes', 'Game', '/roms', 'game.nes')"
    });
    executor.execute({
      sql: "INSERT INTO rom_files (id, rom_id, relative_path, filename, bytes) VALUES (1, 'r', '.', 'game.nes', 3)"
    });
    executor.execute({ sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, 1, 3)' });
    executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: "INSERT INTO dat_sets VALUES (1, 'Example', 'nes')" });
    executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Game')" });
    executor.execute({ sql: "INSERT INTO dat_entries VALUES (1, 1, 'game.nes')" });
    executor.execute({ sql: "INSERT INTO dat_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: 'INSERT INTO rom_dat_matches VALUES (1, 1)' });
    assert.throws(
      () => executor.execute({ sql: 'INSERT INTO rom_contents (file_id, bytes) VALUES (1, 3)' }),
      /UNIQUE/
    );
    executor.execute({ sql: "DELETE FROM roms WHERE id = 'r'" });
    assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }), []);
    assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_dat_matches' }), []);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM dat_fingerprints' }).length, 1);
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  });
});

test('scan a playlist with nested disc descriptors and register a single logical ROM', () =>
  withTestDirectory('library-', async (root) => {
    const disc = path.join(root, 'Disc 1');
    await mkdir(disc);
    await writeFile(path.join(root, 'Game (USA).m3u'), '#EXTM3U\nDisc 1\\game.cue\nDisc2.chd\n');
    await writeFile(path.join(disc, 'game.cue'), 'FILE "track.bin" BINARY\n');
    await writeFile(path.join(disc, 'track.bin'), 'track');
    await writeFile(path.join(root, 'Disc2.chd'), 'disc');
    await writeFile(path.join(root, 'readme.txt'), 'ignored');
    await withLibrary(async (repository) => {
      const service = new RomScanService(repository, new RomScanner());
      const result = await service.scanFolder(root, 'psx');
      assert.equal(result.roms.length, 1);
      assert.equal(result.ignored, 1);
      assert.deepEqual(result.warnings, []);
      const [rom] = result.roms;
      assert.equal(rom.title, 'Game (USA)');
      assert.equal(rom.entryName, 'Game (USA).m3u');
      assert.deepEqual(
        repository
          .filesForRom(rom.id)
          .map((file) => file.filename)
          .sort(),
        ['Disc2.chd', 'Game (USA).m3u', 'game.cue', 'track.bin']
      );
      await unlink(path.join(disc, 'track.bin'));
      const again = await service.scanFolder(root, 'psx');
      assert.equal(again.roms[0].id, rom.id);
      assert.equal(again.warnings.length, 1);
      assert.equal(
        repository.fileDetails(rom.id).find((file) => file.filename === 'track.bin')?.availability,
        'available'
      );
    });
  }));

test('scan folder-based releases, discover additions, relocate and remove without deleting physical files', () =>
  withTestDirectory('library-', async (root) => {
    const original = path.join(root, 'original');
    const folder = path.join(original, 'Doom');
    await mkdir(path.join(folder, 'DATA'), { recursive: true });
    await writeFile(path.join(folder, 'DOOM.EXE'), 'exe');
    await withLibrary(async (repository, executor) => {
      const service = new RomScanService(repository, new RomScanner());
      const [rom] = (await service.scanFolder(original, 'dos')).roms;
      assert.equal(rom.entryName, 'Doom');
      await writeFile(path.join(folder, 'DATA', 'LEVEL.DAT'), 'level');
      assert.equal((await service.scanFolder(original, 'dos')).roms[0].id, rom.id);
      const files = repository.filesForRom(rom.id);
      assert.equal(files.length, 2);
      executor.execute({ sql: "INSERT INTO games (id, title) VALUES (1, 'Doom')" });
      executor.execute({ sql: "UPDATE roms SET game_id = 1, title = 'Custom Doom' WHERE id = ?" }, rom.id);
      executor.execute({ sql: "INSERT INTO companies VALUES (1, 'Example')" });
      executor.execute({ sql: 'INSERT INTO rom_developers VALUES (?, 1)' }, rom.id);
      executor.execute(
        { sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, ?, 3)' },
        files[0].id
      );
      executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
      const destination = path.join(root, 'destination');
      await mkdir(destination);
      const relocatedFolder = path.join(destination, 'Renamed');
      await rename(folder, relocatedFolder);
      assert.ok(repository.fileDetails(rom.id).every((file) => file.availability === 'available'));
      const moved = repository.relocate(rom.id, destination, 'Renamed').toData();
      assert.equal(moved.id, rom.id);
      assert.equal(moved.title, 'Custom Doom');
      assert.equal(moved.gameId, 1);
      assert.deepEqual(
        repository.filesForRom(rom.id).map((file) => file.relativePath),
        ['Renamed', path.join('Renamed', 'DATA')]
      );
      assert.ok(repository.fileDetails(rom.id).every((file) => file.availability === 'available'));
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }), []);
      assert.equal(repository.remove([rom.id, rom.id]), 1);
      assert.equal(repository.findRom(rom.id), null);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM games' }), []);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM companies' }), []);
      assert.equal(await readFile(path.join(relocatedFolder, 'DOOM.EXE'), 'utf8'), 'exe');
    });
  }));

test('reject circular and escaping descriptor references without committing a scan', () =>
  withTestDirectory('library-', async (root) => {
    const first = path.join(root, 'a.m3u');
    const second = path.join(root, 'b.m3u');
    await writeFile(first, 'b.m3u\n');
    await writeFile(second, 'a.m3u\n');
    await withLibrary(async (repository, executor) => {
      const service = new RomScanService(repository, new RomScanner());
      await assert.rejects(service.scanFolder(root, 'psx'), /Circular/);
      await writeFile(first, '../outside.chd\n');
      await assert.rejects(service.scanFolder(root, 'psx'), /escapes directory boundary/);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM roms' }), []);
    });
  }));

test('reject a shared track across releases and leave the library unchanged', () =>
  withTestDirectory('library-', async (root) => {
    await writeFile(path.join(root, 'a.cue'), 'FILE "track.bin" BINARY\n');
    await writeFile(path.join(root, 'b.cue'), 'FILE "track.bin" BINARY\n');
    await writeFile(path.join(root, 'track.bin'), 'track');
    await withLibrary(async (repository, executor) => {
      const service = new RomScanService(repository, new RomScanner());
      await assert.rejects(service.scanFolder(root, 'psx'), /multiple discovered ROMs/);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM roms' }), []);
    });
  }));

test('cancel a logical scan before committing its ROMs', () =>
  withTestDirectory('library-', async (root) => {
    await writeFile(path.join(root, 'game.nes'), 'rom');
    await withLibrary(async (repository, executor) => {
      const controller = new AbortController();
      const service = new RomScanService(repository, new RomScanner());
      await assert.rejects(
        service.scanFolder(root, 'nes', {
          signal: controller.signal,
          onProgress: () => controller.abort()
        }),
        { name: 'AbortError' }
      );
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM roms' }), []);
    });
  }));

test('discover standalone cartridge files and archives as individual releases', () =>
  withTestDirectory('library-', async (root) => {
    await writeFile(path.join(root, 'Game (USA).nes'), 'rom');
    await writeFile(path.join(root, 'Game (Japan).zip'), 'archive');
    await writeFile(path.join(root, 'notes.txt'), 'notes');
    await withLibrary(async (repository) => {
      const service = new RomScanService(repository, new RomScanner());
      const result = await service.scanFolder(root, 'nes');
      assert.equal(result.ignored, 1);
      assert.deepEqual(result.roms.map((rom) => rom.entryName).sort(), [
        'Game (Japan).zip',
        'Game (USA).nes'
      ]);
      for (const rom of result.roms) {
        const [file] = repository.filesForRom(rom.id);
        assert.equal(repository.filesForRom(rom.id).length, 1);
        assert.equal(file.relativePath, '.');
        assert.equal(file.filename, rom.entryName);
      }
    });
  }));

test('reject relocation onto another registered release and keep both original records', () =>
  withTestDirectory('library-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), 'a');
    await writeFile(path.join(root, 'b.nes'), 'b');
    await withLibrary(async (repository) => {
      const service = new RomScanService(repository, new RomScanner());
      const [a, b] = (await service.scanFolder(root, 'nes')).roms;
      assert.throws(() => repository.relocate(a.id, root, b.entryName), /already belongs/);
      assert.equal(repository.findRom(a.id)?.toData().entryName, a.entryName);
      assert.equal(repository.findRom(b.id)?.toData().entryName, b.entryName);
    });
  }));

test('reject relocation when a secondary file belongs to another ROM without changing records or files', () =>
  withTestDirectory('library-', async (root) => {
    const source = path.join(root, 'source');
    const target = path.join(root, 'target');
    await mkdir(source);
    await mkdir(target);
    for (const directory of [source, target]) {
      await writeFile(path.join(directory, 'game.cue'), 'cue');
      await writeFile(path.join(directory, 'track.bin'), 'track');
    }
    await withLibrary((repository) => {
      const [rom, owner] = repository
        .register([
          {
            path: source,
            entryName: 'game.cue',
            title: 'Game',
            systemId: 'psx',
            files: [path.join(source, 'game.cue'), path.join(source, 'track.bin')]
          },
          {
            path: target,
            entryName: 'track.bin',
            title: 'Track',
            systemId: 'psx',
            files: [path.join(target, 'track.bin')]
          }
        ])
        .map((rom) => rom.toData());
      const originalFiles = repository.filesForRom(rom.id);
      const ownerFiles = repository.filesForRom(owner.id);
      assert.throws(() => repository.relocate(rom.id, target, 'game.cue'), /already registered/);
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      assert.deepEqual(repository.findRom(owner.id)?.toData(), owner);
      assert.deepEqual(repository.filesForRom(rom.id), originalFiles);
      assert.deepEqual(repository.filesForRom(owner.id), ownerFiles);
    });
    for (const directory of [source, target]) {
      assert.equal(await readFile(path.join(directory, 'game.cue'), 'utf8'), 'cue');
      assert.equal(await readFile(path.join(directory, 'track.bin'), 'utf8'), 'track');
    }
  }));

test('failed registration and removal batches preserve existing ROM inspection evidence', () =>
  withTestDirectory('library-', async (root) => {
    const file = path.join(root, 'game.bin');
    await writeFile(file, 'old');
    const discovery = { path: root, entryName: 'game.bin', title: 'Game', systemId: 'psx', files: [file] };
    await withLibrary(async (repository, executor) => {
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      const [physical] = repository.filesForRom(rom.id);
      executor.execute(
        { sql: "UPDATE rom_files SET inspection_status = 'inspected' WHERE id = ?" },
        physical.id
      );
      executor.execute(
        { sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, ?, 3)' },
        physical.id
      );
      executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
      executor.execute({ sql: "INSERT INTO dat_sets VALUES (1, 'Example', 'psx')" });
      executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Game')" });
      executor.execute({ sql: "INSERT INTO dat_entries VALUES (1, 1, 'game.bin')" });
      executor.execute({ sql: 'INSERT INTO rom_dat_matches VALUES (1, 1)' });
      const originalFiles = repository.filesForRom(rom.id);
      const evidence = () => [
        executor.findAll({ sql: 'SELECT * FROM rom_contents' }),
        executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }),
        executor.findAll({ sql: 'SELECT * FROM rom_dat_matches' })
      ];
      const originalEvidence = evidence();
      await writeFile(file, 'changed contents');
      assert.throws(() => repository.register([discovery, { ...discovery, title: ' ' }]), /Invalid/);
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      assert.deepEqual(repository.filesForRom(rom.id), originalFiles);
      assert.deepEqual(evidence(), originalEvidence);
      assert.throws(() => repository.remove([rom.id, 'missing']));
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      assert.deepEqual(repository.filesForRom(rom.id), originalFiles);
      assert.deepEqual(evidence(), originalEvidence);
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
      assert.equal(await readFile(file, 'utf8'), 'changed contents');
    });
  }));

test('scan persists fingerprints once and skips registered inspected files', () =>
  withTestDirectory('library-', async (root) => {
    await writeFile(path.join(root, 'game.nes'), 'rom');
    await withLibrary(async (repository, executor) => {
      let reads = 0;
      const service = new RomScanService(repository, new RomScanner(), {
        inspectNew: async () => {
          reads++;
          return {
            bytes: 3,
            modifiedAt: 1,
            status: 'inspected',
            contents: [
              { entryPath: null, bytes: 3, fingerprints: [{ algorithm: 'crc32', hash: '12345678' }] }
            ]
          };
        }
      });
      const first = await service.scanFolder(root, 'nes');
      assert.equal(first.roms.length, 1);
      assert.equal(repository.filesForRom(first.roms[0].id)[0].inspectionStatus, 'inspected');
      assert.equal(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }).length, 1);
      await service.scanFolder(root, 'nes');
      assert.equal(reads, 1);
    });
  }));

test('repeat scan does not reopen a registered disc descriptor', () =>
  withTestDirectory('library-', async (root) => {
    const cue = path.join(root, 'game.cue');
    await writeFile(cue, 'FILE "game.bin" BINARY\n  TRACK 01 MODE1/2352\n    INDEX 01 00:00:00\n');
    await writeFile(path.join(root, 'game.bin'), 'rom');
    await withLibrary(async (repository) => {
      let reads = 0;
      const service = new RomScanService(repository, new RomScanner(), {
        inspectNew: async () => {
          reads++;
          return {
            bytes: 3,
            modifiedAt: 1,
            status: 'inspected',
            contents: [
              { entryPath: null, bytes: 3, fingerprints: [{ algorithm: 'crc32', hash: '12345678' }] }
            ]
          };
        }
      });
      const first = await service.scanFolder(root, 'psx');
      assert.equal(first.roms.length, 1);
      assert.equal(reads, 2);
      await writeFile(cue, 'FILE "game.cue" BINARY\n');
      const again = await service.scanFolder(root, 'psx');
      assert.equal(again.roms.length, 0);
      assert.equal(reads, 2);
    });
  }));

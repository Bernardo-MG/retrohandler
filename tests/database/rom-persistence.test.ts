import assert from 'node:assert/strict';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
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
  registry.load('rom-validation', path.join(database, 'queries/rom-validation.sql'));
  registry.load('company', path.join(database, 'queries/company.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.transaction(() => {
      executor.executeBatch('librarySchema.create');
      executor.setUserVersion(2);
    });
    return await run(new SqliteRomRepository(executor), executor);
  } finally {
    handle.close();
  }
}

test('library schema contains the 20 v2 tables with valid foreign keys', async () => {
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
        'rom_developers',
        'rom_disks',
        'rom_entry_points',
        'rom_genres',
        'rom_languages',
        'rom_metadata',
        'rom_publishers',
        'rom_regions',
        'rom_validations',
        'roms'
      ]
    );
    assert.equal(
      executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version,
      2
    );
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  });
});

test('register launch paths without observing the source directory', () =>
  withTestDirectory('library-', async (root) => {
    await withLibrary((repository) => {
      const folder = path.join(root, 'offline', 'Doom');
      const discovery = {
        path: folder,
        title: 'Doom',
        systemId: 'dos',
        entryPoints: [
          { relativePath: 'DOOM.EXE', label: 'Game' },
          { relativePath: 'SETUP.EXE', label: 'Setup' }
        ],
        disks: [{ relativePath: 'install.iso', label: 'Install', number: null, side: null, order: null }]
      };
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      assert.equal(rom.path, folder);
      assert.deepEqual(
        repository.entryPointsForRom(rom.id).map(({ relativePath, label }) => ({ relativePath, label })),
        discovery.entryPoints
      );
      assert.deepEqual(
        repository.disksForRom(rom.id).map(({ id: _id, romId: _romId, ...disk }) => disk),
        discovery.disks
      );
      const [again] = repository.register([discovery]).map((rom) => rom.toData());
      assert.notEqual(again.id, rom.id);
    });
  }));

test('register only valid normalized ROM titles and reject invalid batches atomically', () =>
  withTestDirectory('library-', async (root) => {
    const file = path.join(root, 'game.nes');
    await writeFile(file, 'data');
    await withLibrary((repository, executor) => {
      const discovery = {
        path: root,
        title: '  Game  ',
        systemId: 'nes',
        entryPoints: [{ relativePath: 'game.nes', label: null }]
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
      assert.equal(rom.path, root);
      assert.deepEqual(
        repository.disksForRom(rom.id).map(({ relativePath, order }) => [relativePath, order]),
        [
          ['Disc 1/game.cue', 1],
          ['Disc2.chd', 2]
        ]
      );
      await unlink(path.join(disc, 'track.bin'));
      const again = await service.scanFolder(root, 'psx');
      assert.notEqual(again.roms[0].id, rom.id);
      assert.equal(again.warnings.length, 1);
    });
  }));

test('scan folder-based releases, discover additions and remove without deleting physical files', () =>
  withTestDirectory('library-', async (root) => {
    const original = path.join(root, 'original');
    const folder = path.join(original, 'Doom');
    await mkdir(path.join(folder, 'DATA'), { recursive: true });
    await writeFile(path.join(folder, 'DOOM.EXE'), 'exe');
    await withLibrary(async (repository, executor) => {
      const service = new RomScanService(repository, new RomScanner());
      const [rom] = (await service.scanFolder(original, 'dos')).roms;
      assert.equal(rom.path, folder);
      assert.deepEqual(repository.entryPointsForRom(rom.id), []);
      await writeFile(path.join(folder, 'DATA', 'LEVEL.DAT'), 'level');
      executor.execute({ sql: "INSERT INTO games (id, title) VALUES (1, 'Doom')" });
      executor.execute({ sql: "UPDATE roms SET game_id = 1, title = 'Custom Doom' WHERE id = ?" }, rom.id);
      executor.execute({ sql: "INSERT INTO companies VALUES (1, 'Example')" });
      executor.execute({ sql: 'INSERT INTO rom_developers VALUES (?, 1)' }, rom.id);
      assert.equal(repository.remove([rom.id, rom.id]), 1);
      assert.equal(repository.findRom(rom.id), null);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM games' }), []);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM companies' }), []);
      assert.equal(await readFile(path.join(folder, 'DOOM.EXE'), 'utf8'), 'exe');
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
      assert.deepEqual(
        result.roms
          .flatMap((rom) => repository.entryPointsForRom(rom.id).map(({ relativePath }) => relativePath))
          .sort(),
        ['Game (Japan).zip', 'Game (USA).nes']
      );
      for (const rom of result.roms) {
        assert.equal(repository.entryPointsForRom(rom.id).length, 1);
        assert.equal(rom.path, root);
        assert.deepEqual(repository.disksForRom(rom.id), []);
      }
    });
  }));

test('failed registration and removal batches preserve existing ROM validation results', () =>
  withTestDirectory('library-', async (root) => {
    const file = path.join(root, 'game.bin');
    await writeFile(file, 'old');
    const discovery = {
      path: root,
      title: 'Game',
      systemId: 'psx',
      entryPoints: [{ relativePath: 'game.bin', label: null }]
    };
    await withLibrary(async (repository, executor) => {
      const [rom] = repository.register([discovery]).map((rom) => rom.toData());
      executor.execute({ sql: "INSERT INTO dat_sets VALUES (1, 'Example', 'psx')" });
      executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Game')" });
      executor.execute({ sql: "INSERT INTO dat_entries VALUES (1, 1, 'game.bin')" });
      executor.execute(
        { sql: 'INSERT INTO rom_validations (rom_id, dat_id, dat_game_id) VALUES (?, 1, 1)' },
        rom.id
      );
      const originalFiles = repository.entryPointsForRom(rom.id);
      const evidence = () => [executor.findAll({ sql: 'SELECT * FROM rom_validations' })];
      const originalEvidence = evidence();
      await writeFile(file, 'changed contents');
      assert.throws(() => repository.register([discovery, { ...discovery, title: ' ' }]), /Invalid/);
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      assert.deepEqual(repository.entryPointsForRom(rom.id), originalFiles);
      assert.deepEqual(evidence(), originalEvidence);
      assert.throws(() => repository.remove([rom.id, 'missing']));
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      assert.deepEqual(repository.entryPointsForRom(rom.id), originalFiles);
      assert.deepEqual(evidence(), originalEvidence);
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
      assert.equal(await readFile(file, 'utf8'), 'changed contents');
    });
  }));

test('invalid relative launch paths roll back registration', () =>
  withTestDirectory('library-', async (root) => {
    await withLibrary((repository, executor) => {
      const discovery = {
        path: root,
        systemId: 'nes',
        title: 'Game',
        entryPoints: [{ relativePath: 'game.nes', label: null }]
      };
      assert.throws(
        () =>
          repository.register([
            discovery,
            { ...discovery, entryPoints: [{ relativePath: '../other.nes', label: null }] }
          ]),
        /Invalid ROM relative path/
      );
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM roms' }), []);
      assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_entry_points' }), []);
    });
  }));

test('edit selected launch paths atomically and invalidate validation only when paths change', () =>
  withTestDirectory('library-', async (root) => {
    await withLibrary((repository, executor) => {
      const entries = [{ relativePath: 'game.nes', label: null }];
      const [rom] = repository
        .register([{ path: root, systemId: 'nes', title: 'Game', entryPoints: entries }])
        .map((rom) => rom.toData());
      executor.execute({ sql: "INSERT INTO dat_sets (id, name, system_id) VALUES (1, 'DAT', 'nes')" });
      executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Game')" });
      executor.execute('rom-validation.insert', rom.id, 1, 1);
      const records = () => executor.findAll('rom-validation.findForRom', rom.id);
      const original = records();
      repository.updateLaunchPaths(rom.id, [{ ...entries[0], label: 'Launch' }], []);
      assert.equal(repository.entryPointsForRom(rom.id)[0].label, 'Launch');
      assert.deepEqual(records(), original);
      const disk = { relativePath: 'disk1.iso', number: 1, label: null, side: 'A', order: 1 };
      assert.throws(
        () => repository.updateLaunchPaths(rom.id, entries, [disk, { ...disk, relativePath: 'disk2.iso' }]),
        /UNIQUE/
      );
      assert.equal(repository.entryPointsForRom(rom.id)[0].label, 'Launch');
      assert.deepEqual(repository.disksForRom(rom.id), []);
      assert.deepEqual(records(), original);
      assert.throws(
        () => repository.updateLaunchPaths(rom.id, [...entries, entries[0]], []),
        /Duplicate launch path/
      );
      assert.throws(
        () => repository.updateLaunchPaths(rom.id, [{ relativePath: '../game.nes', label: null }], []),
        /Invalid ROM relative path/
      );
      assert.deepEqual(records(), original);
      repository.updateLaunchPaths(
        rom.id,
        [
          { relativePath: 'game.zip/START.EXE', label: 'Game' },
          { relativePath: 'game.zip/SETUP.EXE', label: 'Setup' }
        ],
        [
          disk,
          { ...disk, relativePath: 'install.iso', label: 'Install', number: null, side: null, order: null }
        ]
      );
      assert.equal(repository.entryPointsForRom(rom.id).length, 2);
      assert.equal(repository.disksForRom(rom.id)[1].order, null);
      assert.deepEqual(records(), []);
      assert.deepEqual(repository.findRom(rom.id)?.toData(), rom);
      repository.updateLaunchPaths(rom.id, [], []);
      assert.deepEqual(repository.entryPointsForRom(rom.id), []);
      assert.deepEqual(repository.disksForRom(rom.id), []);
      assert.throws(() => repository.updateLaunchPaths('missing', [], []), /ROM not found/);
    });
  }));

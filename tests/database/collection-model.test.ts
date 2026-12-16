import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import { SqliteCollectionRepository } from '../../src/main/database/repositories/collection';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

async function withCollection<T>(
  run: (repository: SqliteCollectionRepository, executor: QueryExecutor) => T | Promise<T>
): Promise<T> {
  const registry = new SqlQueryRegistry();
  const database = path.resolve(__dirname, '../../src/main/database');
  registry.load('collectionSchema', path.join(database, 'schema/collection.sql'));
  registry.load('collection', path.join(database, 'queries/collection.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.transaction(() => {
      executor.executeBatch('collectionSchema.create');
      executor.setUserVersion(1);
    });
    return await run(new SqliteCollectionRepository(executor), executor);
  } finally {
    handle.close();
  }
}

test('collection schema contains the 21 v1 tables with valid foreign keys', async () => {
  await withCollection((_repository, executor) => {
    const tables = executor.findAll<{ name: string }>({
      sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name"
    });
    assert.deepEqual(tables.map(({ name }) => name), [
      'companies', 'dat_entries', 'dat_fingerprints', 'dat_games', 'dat_sets', 'games',
      'genres', 'languages', 'regions', 'rom_artworks', 'rom_contents', 'rom_dat_matches',
      'rom_developers', 'rom_files', 'rom_fingerprints', 'rom_genres', 'rom_languages',
      'rom_metadata', 'rom_publishers', 'rom_regions', 'roms'
    ]);
    assert.equal(executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version, 1);
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  });
});

test('register a folder release with relative file paths and preserve its identity on rediscovery', () =>
  withTestDirectory('collection-', async (root) => {
    const folder = path.join(root, 'Doom');
    const data = path.join(folder, 'DATA');
    await mkdir(data, { recursive: true });
    const executable = path.join(folder, 'DOOM.EXE');
    const level = path.join(data, 'LEVEL.DAT');
    await writeFile(executable, 'exe');
    await writeFile(level, 'level');
    await withCollection((repository, executor) => {
      const discovery = { path: root, entryName: 'Doom', title: 'Doom', systemId: 'dos', files: [executable, level] };
      const [rom] = repository.register([discovery]);
      assert.match(rom.id, /^[0-9a-f-]{36}$/);
      assert.deepEqual(repository.filesForRom(rom.id).map((file) => [file.relativePath, file.filename]), [
        ['Doom', 'DOOM.EXE'], [path.join('Doom', 'DATA'), 'LEVEL.DAT']
      ]);
      executor.execute({ sql: 'UPDATE roms SET title = ?, system_id = ? WHERE id = ?' }, 'My Doom', 'pc', rom.id);
      const [again] = repository.register([discovery]);
      assert.equal(again.id, rom.id);
      assert.equal(again.title, 'My Doom');
      assert.equal(again.systemId, 'pc');
      assert.equal(repository.filesForRom(rom.id).length, 2);
    });
  }));

test('reject overlapping physical file ownership atomically', () =>
  withTestDirectory('collection-', async (root) => {
    const folder = path.join(root, 'Game');
    await mkdir(folder);
    const file = path.join(folder, 'game.bin');
    await writeFile(file, 'data');
    await withCollection((repository, executor) => {
      const directory = { path: root, entryName: 'Game', title: 'Game', systemId: 'dos', files: [file] };
      const standalone = { path: folder, entryName: 'game.bin', title: 'Game', systemId: 'psx', files: [file] };
      assert.throws(() => repository.register([directory, standalone]), /already belongs/);
      assert.equal(executor.findRequired<{ total: number }>({ sql: 'SELECT count(*) AS total FROM roms' }).total, 0);
      const [rom] = repository.register([standalone]);
      assert.equal(repository.filesForRom(rom.id)[0].relativePath, '.');
    });
  }));

test('reject a physical file outside a directory release boundary', () =>
  withTestDirectory('collection-', async (root) => {
    const folder = path.join(root, 'Game');
    await mkdir(folder);
    const outside = path.join(root, 'outside.bin');
    await writeFile(outside, 'data');
    await withCollection((repository) => {
      assert.throws(() => repository.register([
        { path: root, entryName: 'Game', title: 'Game', systemId: 'dos', files: [outside] }
      ]), /outside the ROM boundary/);
    });
  }));

test('file changes invalidate contents and fingerprints and reset inspection status', () =>
  withTestDirectory('collection-', async (root) => {
    const file = path.join(root, 'game.bin');
    await writeFile(file, 'old');
    const discovery = { path: root, entryName: 'game.bin', title: 'Game', systemId: 'psx', files: [file] };
    await withCollection(async (repository, executor) => {
      const [rom] = repository.register([discovery]);
      const [physical] = repository.filesForRom(rom.id);
      executor.execute({ sql: "UPDATE rom_files SET inspection_status = 'inspected' WHERE id = ?" }, physical.id);
      executor.execute({ sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, ?, 3)' }, physical.id);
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
  await withCollection((_repository, executor) => {
    executor.execute({ sql: "INSERT INTO roms (id, system_id, title, path, entry_name) VALUES ('r', 'nes', 'Game', '/roms', 'game.nes')" });
    executor.execute({ sql: "INSERT INTO rom_files (id, rom_id, relative_path, filename, bytes) VALUES (1, 'r', '.', 'game.nes', 3)" });
    executor.execute({ sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, 1, 3)' });
    executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: "INSERT INTO dat_sets VALUES (1, 'Example')" });
    executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Game')" });
    executor.execute({ sql: "INSERT INTO dat_entries VALUES (1, 1, 'game.nes')" });
    executor.execute({ sql: "INSERT INTO dat_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: 'INSERT INTO rom_dat_matches VALUES (1, 1)' });
    assert.throws(() => executor.execute({ sql: 'INSERT INTO rom_contents (file_id, bytes) VALUES (1, 3)' }), /UNIQUE/);
    executor.execute({ sql: "DELETE FROM roms WHERE id = 'r'" });
    assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }), []);
    assert.deepEqual(executor.findAll({ sql: 'SELECT * FROM rom_dat_matches' }), []);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM dat_fingerprints' }).length, 1);
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  });
});

import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import type { CollectionExportEntry } from '../../src/main/contracts/collection-export';
import { SqliteCollectionArtworkRepository } from '../../src/main/database/repositories/collection-artwork';
import { SqliteCollectionExportRepository } from '../../src/main/database/repositories/collection-export';
import { SqliteCollectionMetadataRepository } from '../../src/main/database/repositories/collection-metadata';
import { ExportInputPreparer, ExportService } from '../../src/main/plugins/export';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

const COVER = `${'a'.repeat(64)}.png`;
const LOGO = `${'b'.repeat(64)}.png`;

async function withCollection<T>(
  run: (repository: SqliteCollectionExportRepository, executor: QueryExecutor) => T | Promise<T>
): Promise<T> {
  const database = path.resolve(__dirname, '../../src/main/database');
  const registry = new SqlQueryRegistry();
  registry.loadDirectory(path.join(database, 'queries'));
  registry.load('collectionSchema', path.join(database, 'schema/collection.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.executeBatch('collectionSchema.create');
    return await run(new SqliteCollectionExportRepository(executor), executor);
  } finally {
    handle.close();
  }
}

function entry(root: string, id: string, entryName: string, systemId = 'psx'): CollectionExportEntry {
  return {
    id,
    title: id,
    gameId: null,
    systemId,
    version: null,
    path: root,
    entryName,
    files: [{ relativePath: '.', filename: entryName }],
    metadata: {
      description: null,
      releaseDate: null,
      maxPlayers: null,
      genreNames: [],
      developers: [],
      publishers: []
    },
    artworks: []
  };
}

function options(destination: string, overrides: Partial<ExportOptions> = {}): ExportOptions {
  return { systemId: null, destination, includeArtwork: false, overrides: {}, ...overrides };
}

function workflow(entries: CollectionExportEntry[]) {
  const validator = new RetroPieValidator();
  const library = {
    selectExportEntries: () => entries,
    protectedRoots: () => entries.map((rom) => rom.path)
  };
  return new ExportService(
    new ExportInputPreparer(library, library),
    { id: 'test', name: 'Test', export: async () => assert.fail('Unexpected export execution') },
    validator
  );
}

test('export selection reads each logical release once with its own normalized metadata, artwork and files', () =>
  withTestDirectory('rh-collection-export-', async (root) =>
    withCollection((repository, executor) => {
      const first = path.join(root, 'first');
      const second = path.join(root, 'second');
      executor.execute('collection.insertRom', 'a', 'psx', 'Disc release', first, 'Game.m3u');
      executor.execute('collection.insertRom', 'b', 'snes', 'Archive release', second, 'Game.zip');
      executor.execute('collection.insertFile', 'a', '.', 'Game.m3u', 8, 1);
      executor.execute('collection.insertFile', 'a', 'Disc 1', 'Track.bin', 64, 1);
      executor.execute('collection.insertFile', 'b', '.', 'Game.zip', 12, 1);
      executor.execute(
        { sql: 'INSERT INTO rom_contents (file_id, entry_path, bytes) VALUES (3, ?, 4)' },
        'one.sfc'
      );
      executor.execute(
        { sql: 'INSERT INTO rom_contents (file_id, entry_path, bytes) VALUES (3, ?, 4)' },
        'two.sfc'
      );
      executor.execute({ sql: "INSERT INTO games (id, title) VALUES (1, 'Group title')" });
      executor.execute({ sql: 'UPDATE roms SET game_id = 1' });
      const metadata = new SqliteCollectionMetadataRepository(executor);
      metadata.update('a', {
        description: 'Release description',
        releaseDate: '1997-03',
        maxPlayers: 2,
        genres: ['rpg', 'action'],
        developers: ['Studio A', 'Studio B'],
        publishers: ['Studio A']
      });
      const artwork = new SqliteCollectionArtworkRepository(executor);
      artwork.assign('a', 'boxart', COVER);
      artwork.assign('a', 'logo', LOGO);
      const selection = repository.selectExportEntries(null);
      assert.deepEqual(
        selection.map(({ id }) => id),
        ['a', 'b']
      );
      assert.deepEqual(selection[0], {
        ...entry(first, 'a', 'Game.m3u'),
        title: 'Disc release',
        gameId: 1,
        files: [
          { relativePath: '.', filename: 'Game.m3u' },
          { relativePath: 'Disc 1', filename: 'Track.bin' }
        ],
        metadata: {
          description: 'Release description',
          releaseDate: '1997-03',
          maxPlayers: 2,
          genreNames: ['Action', 'Role-playing'],
          developers: ['Studio A', 'Studio B'],
          publishers: ['Studio A']
        },
        artworks: [
          { type: 'boxart', filename: COVER },
          { type: 'logo', filename: LOGO }
        ]
      });
      assert.deepEqual(selection[1].metadata, entry(second, 'b', 'Game.zip').metadata);
      assert.deepEqual(selection[1].artworks, []);
      assert.deepEqual(selection[1].files, [{ relativePath: '.', filename: 'Game.zip' }]);
      assert.deepEqual(
        repository.selectExportEntries('snes').map(({ id }) => id),
        ['b']
      );
      assert.deepEqual(repository.protectedRoots(), [first, second]);
      assert.throws(() => repository.selectExportEntries('../snes'), /Invalid export system/);
    })
  ));

test('export selection includes releases beyond the visible library page', () =>
  withTestDirectory('rh-collection-export-', (root) =>
    withCollection((repository, executor) => {
      executor.transaction(() => {
        for (let index = 0; index < 205; index++) {
          const name = `Game ${index}.nes`;
          executor.execute('collection.insertRom', String(index), 'nes', name, root, name);
          executor.execute('collection.insertFile', String(index), '.', name, 12, 1);
        }
      });
      assert.equal(repository.selectExportEntries('nes').length, 205);
    })
  ));

test('destination protection includes offline and unselected ROM roots, including roots registered later', () =>
  withTestDirectory('rh-collection-export-', async (root) =>
    withCollection(async (repository, executor) => {
      const selected = path.join(root, 'offline');
      const unselected = path.join(root, 'other');
      executor.execute('collection.insertRom', 'a', 'nes', 'Game A', selected, 'A.nes');
      executor.execute('collection.insertFile', 'a', '.', 'A.nes', 1, 1);
      executor.execute('collection.insertRom', 'b', 'snes', 'Game B', unselected, 'B.sfc');
      const preparer = new ExportInputPreparer(repository, repository);
      const destination = path.join(root, 'export');
      await assert.rejects(
        preparer.prepare(options(path.join(unselected, 'out'), { systemId: 'nes' })),
        /overlaps/
      );
      await assert.rejects(preparer.prepare(options(root, { systemId: 'nes' })), /overlaps/);
      const prepared = await preparer.prepare(options(destination, { systemId: 'nes' }));
      assert.deepEqual(
        prepared.entries.map(({ id }) => id),
        ['a']
      );
      executor.execute('collection.insertRom', 'c', 'gb', 'Game C', destination, 'C.gb');
      await assert.rejects(prepared.destination.validateProtection(), /overlaps/);
      await assert.rejects(stat(destination), { code: 'ENOENT' });
    })
  ));

test('logical entry collisions across systems require an explicit release selection', () =>
  withTestDirectory('rh-collection-export-', async (root) => {
    const first = entry(path.join(root, 'one'), 'a', 'Game.zip', 'nes');
    const second = entry(path.join(root, 'two'), 'b', 'GAME.ZIP', 'snes');
    const service = workflow([first, second]);
    const review = await service.prepare(
      options(path.join(root, 'export'), { overrides: { nes: 'shared', snes: 'shared' } })
    );
    assert.deepEqual(review.validation.collisions, [
      {
        path: 'roms/shared/game.zip',
        candidates: [first, second].map((rom) => ({
          id: rom.id,
          source: rom.path,
          path: path.join(rom.path, rom.entryName)
        }))
      }
    ]);
    assert.throws(() => service.plan(review, {}), /Resolve all filename collisions/);
    assert.throws(() => service.plan(review, { 'roms/shared/game.zip': 'other' }), /Invalid ROM selection/);
    const plan = service.plan(review, { 'roms/shared/game.zip': 'b' });
    assert.deepEqual(plan.folders[0].entries, [second]);
    assert.equal(plan.skippedRoms, 1);
  }));

test('selected multi-file releases cannot claim the same companion file in a shared destination', () =>
  withTestDirectory('rh-collection-export-', async (root) => {
    const first = entry(path.join(root, 'one'), 'a', 'First.cue');
    const second = entry(path.join(root, 'two'), 'b', 'Second.m3u');
    first.files = [...first.files, { relativePath: 'Tracks', filename: 'Disc.bin' }];
    second.files = [...second.files, { relativePath: 'Tracks', filename: 'DISC.BIN' }];
    const service = workflow([first, second]);
    const destination = path.join(root, 'export');
    const review = await service.prepare(options(destination));
    assert.equal(review.validation.exportableRoms, 2);
    assert.throws(
      () => service.plan(review, {}),
      /Duplicate export destination: roms\/psx\/Tracks\/DISC.BIN/
    );
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  }));

test('directory releases reserve their subtree while distinct companions can share a directory', () =>
  withTestDirectory('rh-collection-export-', async (root) => {
    const validator = new RetroPieValidator();
    const destination = new FileDestination(path.join(root, 'export'));
    const first = entry(root, 'a', 'First.m3u');
    const second = entry(root, 'b', 'Second.cue');
    first.files = [...first.files, { relativePath: 'Tracks', filename: 'one.bin' }];
    second.files = [...second.files, { relativePath: 'Tracks', filename: 'two.bin' }];
    const folderExport = { destination, folder: 'psx', entries: [first, second], includeArtwork: false };
    assert.doesNotThrow(() => validator.validateFolderExport(folderExport));
    const folder = entry(root, 'directory', 'Tracks');
    folder.files = [{ relativePath: 'Tracks', filename: 'data.bin' }];
    assert.throws(
      () => validator.validateFolderExport({ ...folderExport, entries: [first, folder] }),
      /Duplicate export destination/
    );
    const file = entry(root, 'file', 'Tracks');
    assert.throws(
      () => validator.validateFolderExport({ ...folderExport, entries: [file, first] }),
      /Duplicate export destination/
    );
  }));

test('companion paths may not collide with gamelist or the selected artwork namespace', () =>
  withTestDirectory('rh-collection-export-', async (root) => {
    const validator = new RetroPieValidator();
    const destination = new FileDestination(path.join(root, 'export'));
    const rom = entry(root, 'a', 'Game.m3u');
    const folderExport = { destination, folder: 'psx', entries: [rom], includeArtwork: false };
    rom.files = [...rom.files, { relativePath: '.', filename: 'GAMELIST.XML' }];
    assert.throws(() => validator.validateFolderExport(folderExport), /Duplicate export destination/);
    rom.files = [rom.files[0], { relativePath: 'images', filename: 'track.bin' }];
    rom.artworks = [{ type: 'logo', filename: LOGO }];
    assert.doesNotThrow(() => validator.validateFolderExport(folderExport));
    assert.throws(
      () => validator.validateFolderExport({ ...folderExport, includeArtwork: true }),
      /Duplicate export destination/
    );
  }));

test('invalid physical inventories are reported and not silently reduced to an entry filename', () =>
  withTestDirectory('rh-collection-export-', (root) => {
    const validator = new RetroPieValidator();
    const valid = entry(root, 'valid', 'Game.zip');
    const invalid = entry(root, 'invalid', 'Bad.m3u');
    for (const files of [
      [],
      [{ relativePath: '..', filename: 'track.bin' }],
      [{ relativePath: '.', filename: 'not-the-entry.bin' }],
      [{ relativePath: 'Bad.m3u', filename: 'NUL' }]
    ]) {
      invalid.files = files;
      const result = validator.validate([valid, invalid], {});
      assert.equal(result.validation.exportableRoms, 1);
      assert.equal(result.validation.skippedRoms, 1);
      assert.equal(result.validation.warnings.length, 1);
      assert.throws(() => validator.validate([invalid], {}), /No exportable ROMs/);
    }
  }));

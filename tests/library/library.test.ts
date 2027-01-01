import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Rom } from '../../src/domain/model/rom';
import { Game } from '../../src/domain/model/game';
import { test } from 'node:test';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import type { Identification, CompletenessStatus } from '../../src/contracts/identification';
import type { LibraryBrowseQuery, LibraryQuery } from '../../src/contracts/library/library-browse';
import type { RomIdentificationEvaluator } from '../../src/main/library/library-ports';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { SqliteGameRepository } from '../../src/main/database/repositories/game';
import { SqliteLibraryRepository } from '../../src/main/database/repositories/library';
import { LibraryService } from '../../src/main/library/library-service';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

const COVER = `${'a'.repeat(64)}.png`;

async function withLibrary<T>(
  run: (
    repository: SqliteLibraryRepository,
    executor: QueryExecutor,
    games: SqliteGameRepository
  ) => T | Promise<T>
): Promise<T> {
  const registry = new SqlQueryRegistry();
  const database = path.resolve(__dirname, '../../src/main/database');
  registry.load('librarySchema', path.join(database, 'schema/library.sql'));
  registry.load('identification', path.join(database, 'queries/identification.sql'));
  registry.load('rom-validation', path.join(database, 'queries/rom-validation.sql'));
  registry.load('rom', path.join(database, 'queries/rom.sql'));
  registry.load('game', path.join(database, 'queries/game.sql'));
  registry.load('library', path.join(database, 'queries/library.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.executeBatch('librarySchema.create');
    return await run(new SqliteLibraryRepository(executor), executor, new SqliteGameRepository(executor));
  } finally {
    handle.close();
  }
}

function seed(executor: QueryExecutor): void {
  executor.execute('rom.insertRom', 'a', 'nes', 'Mario', '/roms/nes', 'Mario (USA).nes');
  executor.execute('rom.insertRom', 'b', 'nes', 'Mario', '/other/nes', 'Mario (Japan).nes');
  executor.execute('rom.insertRom', 'c', 'snes', 'Zelda', '/roms/snes', 'Zelda.sfc');
  executor.execute('rom.insertRom', 'd', 'nes', 'Game_%', '/roms/nes', 'Game_%.nes');
  executor.execute('rom.insertFile', 'a', '.', 'Mario (USA).nes', 10, 1);
  executor.execute('rom.insertFile', 'a', '.', 'Mario.txt', 5, 1);
  executor.execute('rom.insertFile', 'b', '.', 'Mario (Japan).nes', 8, 1);
  executor.execute('rom.insertFile', 'c', '.', 'Zelda.sfc', 20, 1);
  executor.execute('rom.insertFile', 'd', '.', 'Game_%.nes', 1, 1);
  executor.execute({ sql: 'UPDATE roms SET version = ? WHERE id = ?' }, 'Rev 1', 'a');
  executor.execute({ sql: 'INSERT INTO rom_metadata VALUES (?, ?, ?, ?)' }, 'a', 'Description', '1985', 2);
  executor.execute({ sql: 'INSERT INTO rom_artworks VALUES (?, ?, ?)' }, 'a', 'boxart', COVER);
  executor.execute({ sql: 'INSERT INTO rom_artworks VALUES (?, ?, ?)' }, 'a', 'screenshot', COVER);
  executor.execute({
    sql: "INSERT INTO rom_genres VALUES ('a', 'platform'), ('a', 'action'), ('b', 'platform')"
  });
  executor.execute({ sql: "INSERT INTO rom_regions VALUES ('a', 'US'), ('b', 'JP')" });
  executor.execute({ sql: "INSERT INTO rom_languages VALUES ('a', 'en'), ('b', 'ja')" });
}

function query(overrides: Partial<LibraryBrowseQuery> = {}): LibraryBrowseQuery {
  return { search: '', systemId: null, sort: 'title', descending: false, offset: 0, limit: 2, ...overrides };
}

function result(
  status: Identification['status'],
  completeness: CompletenessStatus | null = null
): Identification {
  return {
    status,
    completeness:
      completeness === null
        ? null
        : {
            status: completeness,
            expected: 2,
            matched: completeness === 'complete' ? 2 : 1,
            missing: completeness === 'unknown' ? null : completeness === 'complete' ? 0 : 1,
            extra: completeness === 'unknown' ? null : 0,
            exact: completeness === 'complete'
          },
    comparisons: []
  };
}

function identificationReader(seen: string[]): RomIdentificationEvaluator {
  const states = new Map<string, Identification>([
    ['a', result('verified', 'complete')],
    ['b', result('verified', 'partial')],
    ['c', result('verified', 'complete')],
    ['d', result('pending')]
  ]);
  return {
    async evaluateRoms(ids) {
      return ids.map((id) => {
        seen.push(id);
        const state = states.get(id);
        if (!state) {
          throw new Error('Unexpected ROM.');
        }
        return state;
      });
    }
  };
}

test('an empty library has no groups or systems and zero totals', () =>
  withLibrary((repository) => {
    assert.deepEqual(repository.queryLibrary(query()), { items: [], total: 0 });
    assert.deepEqual(repository.listGames(), []);
    assert.equal(repository.findEntry('absent'), null);
    const statistics = repository.statistics();
    assert.deepEqual(
      { ...statistics.total },
      { romCount: 0, groupedRomCount: 0, gameCount: 0, fileCount: 0, bytes: 0 }
    );
    assert.deepEqual(statistics.systems, []);
  }));

test('browse logical ROMs across directories and count their physical files only once', () =>
  withLibrary((repository, executor) => {
    seed(executor);
    const page = repository.queryLibrary(query({ systemId: 'nes', sort: 'bytes', descending: true }));
    assert.equal(page.total, 3);
    assert.deepEqual(
      page.items.map(({ id, bytes, fileCount }) => [id, bytes, fileCount]),
      [
        ['a', 15, 2],
        ['b', 8, 1]
      ]
    );
    assert.equal(page.items[0].releaseDate, '1985');
    assert.equal(page.items[0].boxartFilename, COVER);
    assert.equal(page.items[1].boxartFilename, null);
    assert.equal(page.items[1].releaseDate, null);
    assert.deepEqual(
      repository
        .queryLibrary(query({ systemId: 'nes', sort: 'bytes', descending: true, offset: 2 }))
        .items.map(({ id }) => id),
      ['d']
    );
    assert.deepEqual(
      repository.queryLibrary(query({ systemId: 'snes' })).items.map(({ id }) => id),
      ['c']
    );
    assert.deepEqual(repository.queryLibrary(query({ offset: 100 })), { items: [], total: 4 });
  }));

test('title, system and byte ordering have deterministic pagination for duplicate titles', () =>
  withLibrary((repository, executor) => {
    seed(executor);
    assert.deepEqual(
      repository.queryLibrary(query()).items.map(({ id }) => id),
      ['d', 'a']
    );
    assert.deepEqual(
      repository.queryLibrary(query({ offset: 2 })).items.map(({ id }) => id),
      ['b', 'c']
    );
    assert.deepEqual(
      repository.queryLibrary(query({ descending: true, limit: 4 })).items.map(({ id }) => id),
      ['c', 'a', 'b', 'd']
    );
    assert.deepEqual(
      repository.matchingRomIds(query({ sort: 'system', descending: true, offset: 1, limit: 1 })),
      ['c', 'a', 'b', 'd']
    );
    assert.deepEqual(repository.matchingRomIds(query({ sort: 'bytes' })), ['d', 'b', 'a', 'c']);
  }));

test('literal search and reference filters intersect without duplicating matching releases', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    games.createGame('Super Mario Bros.', ['a', 'b']);
    assert.deepEqual(repository.matchingRomIds(query({ search: 'mario bros' })), ['a', 'b']);
    assert.deepEqual(repository.matchingRomIds(query({ search: 'japan' })), ['b']);
    assert.deepEqual(repository.matchingRomIds(query({ search: ' REV 1 ' })), ['a']);
    assert.deepEqual(repository.matchingRomIds(query({ search: '_' })), ['d']);
    assert.deepEqual(repository.matchingRomIds(query({ search: '%' })), ['d']);
    assert.equal(repository.queryLibrary(query({ search: "' OR 1=1 --" })).total, 0);
    assert.equal(repository.queryLibrary(query({ genre: 'platform' })).total, 2);
    assert.deepEqual(repository.matchingRomIds(query({ genre: 'action', region: 'US', language: 'en' })), [
      'a'
    ]);
    assert.equal(
      repository.queryLibrary(query({ genre: 'platform', region: 'JP', language: 'en' })).total,
      0
    );
    assert.equal(repository.queryLibrary(query({ systemId: 'snes', genre: 'platform' })).total, 0);
  }));

test('create and rename a cross-system group without merging individual ROM identities', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    const group = games.createGame('  Shared game  ', ['a', 'c', 'a']);
    assert.ok(group instanceof Game);
    assert.deepEqual(
      { ...repository.findGame(group.id) },
      { id: group.id, title: 'Shared game', romCount: 2 }
    );
    assert.deepEqual(repository.matchingRomIds(query({ gameId: group.id })), ['a', 'c']);
    assert.deepEqual(repository.matchingRomIds(query({ gameId: null })), ['d', 'b']);
    assert.equal(repository.findEntry('a')?.title, 'Mario');
    assert.equal(repository.findEntry('c')?.systemId, 'snes');
    assert.equal(games.renameGame(group.id, 'Another title').title, 'Another title');
    assert.equal(repository.findEntry('a')?.gameTitle, 'Another title');
    assert.equal(repository.findEntry('a')?.title, 'Mario');
    assert.equal(repository.listGames()[0].romCount, 2);
  }));

test('reassign and ungroup releases transactionally, pruning empty game groups', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    const first = games.createGame('First', ['a', 'b']);
    const second = games.createGame('Second', ['c']);
    assert.equal(games.setGame(first.id, ['c', 'c']), 1);
    assert.deepEqual(
      repository.listGames().map(({ id, romCount }) => [id, romCount]),
      [[first.id, 3]]
    );
    assert.equal(games.removeGame(second.id), false);
    assert.equal(games.setGame(null, ['a', 'b']), 2);
    assert.equal(repository.listGames()[0].romCount, 1);
    assert.equal(repository.findEntry('a')?.gameId, null);
    games.setGame(null, ['c']);
    assert.deepEqual(repository.listGames(), []);
    assert.equal(repository.queryLibrary(query({ gameId: null })).total, 4);
  }));

test('deleting a group unsets membership without deleting metadata, artwork or file records', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    const group = games.createGame('Game', ['a', 'b']);
    executor.execute({ sql: 'INSERT INTO rom_contents (id, file_id, bytes) VALUES (1, 1, 10)' });
    executor.execute({ sql: "INSERT INTO rom_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: "INSERT INTO dat_sets VALUES (1, 'Example', 'nes')" });
    executor.execute({ sql: "INSERT INTO dat_games (id, dat_id, name) VALUES (1, 1, 'Mario')" });
    executor.execute({ sql: "INSERT INTO dat_entries VALUES (1, 1, 'Mario.nes')" });
    executor.execute({ sql: "INSERT INTO dat_fingerprints VALUES (1, 'crc32', '01234567')" });
    executor.execute({ sql: 'INSERT INTO rom_dat_matches VALUES (1, 1)' });
    const before = repository.findEntry('a');
    assert.equal(games.removeGame(group.id), true);
    assert.deepEqual(repository.listGames(), []);
    assert.deepEqual({ ...repository.findEntry('a') }, { ...before, gameId: null, gameTitle: null });
    assert.equal(executor.findAll({ sql: "SELECT * FROM rom_artworks WHERE rom_id = 'a'" }).length, 2);
    assert.equal(executor.findAll({ sql: "SELECT * FROM rom_genres WHERE rom_id = 'a'" }).length, 2);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM rom_fingerprints' }).length, 1);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM rom_dat_matches' }).length, 1);
    assert.equal(executor.findAll({ sql: "SELECT * FROM rom_metadata WHERE rom_id = 'a'" }).length, 1);
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  }));

test('a missing ROM rolls back group creation and multi-ROM reassignment completely', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    const first = games.createGame('First', ['a']);
    const second = games.createGame('Second', ['b']);
    const before = repository.listGames().map((group) => ({ ...group }));
    assert.throws(() => games.createGame('Invalid', ['a', 'missing']), /ROM not found/);
    assert.throws(() => games.setGame(second.id, ['a', 'missing']), /ROM not found/);
    assert.throws(() => games.setGame(null, ['b', 'missing']), /ROM not found/);
    assert.deepEqual(
      repository.listGames().map((group) => ({ ...group })),
      before
    );
    assert.equal(repository.findEntry('a')?.gameId, first.id);
    assert.equal(repository.findEntry('b')?.gameId, second.id);
    assert.throws(() => games.setGame(9999, ['a']), /Game group not found/);
    assert.throws(() => games.renameGame(9999, 'No group'), /Game group not found/);
    assert.equal(games.removeGame(9999), false);
  }));

test('reject empty group selections, invalid group titles and malformed browsing options', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    assert.throws(() => games.createGame('  ', ['a']), /Game title/);
    assert.throws(() => games.createGame('Nul\0title', ['a']), /Invalid metadata text/);
    assert.throws(() => games.createGame('Empty', []), /valid ROM/);
    assert.throws(() => games.createGame('Empty', ['']), /valid ROM/);
    assert.throws(() => games.createGame('Sparse selection', new Array<string>(2)), /valid ROM/);
    assert.throws(() => games.setGame(0, ['a']), /Invalid game group ID/);
    assert.throws(() => games.renameGame(-1, 'Invalid'), /Invalid game group ID/);
    assert.throws(() => games.removeGame(1.5), /Invalid game group ID/);
    assert.deepEqual(repository.listGames(), []);
    for (const invalid of [
      { systemId: '../nes' },
      { search: 'a'.repeat(257) },
      { search: 'a\0' },
      { gameId: 0 },
      { genre: '' }
    ]) {
      assert.throws(() => repository.queryLibrary(query(invalid)), /Invalid library filter/);
    }
    for (const invalid of [{ limit: 0 }, { limit: 201 }, { offset: -1 }, { offset: 1.5 }]) {
      assert.throws(() => repository.queryLibrary(query(invalid)), /Invalid library page/);
    }
    assert.throws(
      () => repository.queryLibrary(query({ sort: 'unknown' as LibraryQuery['sort'] })),
      /Invalid library sort/
    );
  }));

test('statistics count releases, unique groups and physical bytes across systems', () =>
  withLibrary((repository, executor, games) => {
    seed(executor);
    games.createGame('Cross-system', ['a', 'c']);
    const statistics = repository.statistics();
    assert.deepEqual(
      { ...statistics.total },
      { romCount: 4, groupedRomCount: 2, gameCount: 1, fileCount: 5, bytes: 44 }
    );
    assert.deepEqual(
      statistics.systems.map((system) => ({ ...system })),
      [
        { systemId: 'nes', romCount: 3, groupedRomCount: 1, gameCount: 1, fileCount: 4, bytes: 24 },
        { systemId: 'snes', romCount: 1, groupedRomCount: 1, gameCount: 1, fileCount: 1, bytes: 20 }
      ]
    );
  }));

test('an unfiltered browse calculates identification only for the visible page', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const seen: string[] = [];
    const service = new LibraryService(
      repository,
      identificationReader(seen),
      new SqliteRomRepository(executor)
    );
    const page = await service.queryLibrary(query({ offset: 1 }));
    assert.deepEqual(seen, ['a', 'b']);
    assert.equal(page.total, 4);
    assert.deepEqual(
      page.items.map(({ id, identificationStatus, completeness }) => [
        id,
        identificationStatus,
        completeness?.status
      ]),
      [
        ['a', 'verified', 'complete'],
        ['b', 'verified', 'partial']
      ]
    );
  }));

test('apply identification and completeness filters before pagination and return exact totals', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const seen: string[] = [];
    const service = new LibraryService(
      repository,
      identificationReader(seen),
      new SqliteRomRepository(executor)
    );
    const page = await service.queryLibrary(
      query({
        identification: 'verified',
        completeness: 'complete',
        sort: 'bytes',
        descending: true,
        offset: 1,
        limit: 1
      })
    );
    assert.deepEqual(seen, ['c', 'a', 'b', 'd']);
    assert.equal(page.total, 2);
    assert.deepEqual(
      page.items.map(({ id }) => id),
      ['a']
    );
    const unknown = await service.queryLibrary(query({ completeness: 'unknown' }));
    assert.equal(unknown.total, 1);
    assert.equal(unknown.items[0].id, 'd');
    assert.equal(unknown.items[0].completeness, null);
    const outside = await service.queryLibrary(query({ identification: 'verified', offset: 10 }));
    assert.deepEqual(outside, { items: [], total: 3 });
  }));

test('only matching static candidates are evaluated when identification is filtered', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const seen: string[] = [];
    const service = new LibraryService(
      repository,
      identificationReader(seen),
      new SqliteRomRepository(executor)
    );
    const page = await service.queryLibrary(
      query({ systemId: 'nes', region: 'JP', identification: 'verified' })
    );
    assert.deepEqual(seen, ['b']);
    assert.equal(page.total, 1);
    assert.equal(page.items[0].id, 'b');
  }));

test('cancelled browsing never returns a partial page or changes library records', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const controller = new AbortController();
    const seen: string[] = [];
    const evaluator = identificationReader(seen);
    const service = new LibraryService(
      repository,
      {
        async evaluateRoms(ids, signal) {
          const state = await evaluator.evaluateRoms(ids, signal);
          controller.abort();
          return state;
        }
      },
      new SqliteRomRepository(executor)
    );
    await assert.rejects(service.queryLibrary(query({ identification: 'verified' }), controller.signal), {
      name: 'AbortError'
    });
    // Cancellation drains the in-flight batch but does not start another.
    assert.equal(seen.length, 4);
    await assert.rejects(service.queryLibrary(query(), controller.signal), { name: 'AbortError' });
    assert.equal(seen.length, 4);
    assert.equal(repository.queryLibrary(query()).total, 4);
  }));

test('invalid calculated filters and pagination are rejected before evaluating ROMs', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const seen: string[] = [];
    const service = new LibraryService(
      repository,
      identificationReader(seen),
      new SqliteRomRepository(executor)
    );
    await assert.rejects(
      service.queryLibrary(query({ identification: 'error' as LibraryBrowseQuery['identification'] })),
      /Invalid library identification filter/
    );
    await assert.rejects(
      service.queryLibrary(query({ completeness: 'extra' as LibraryBrowseQuery['completeness'] })),
      /Invalid library identification filter/
    );
    await assert.rejects(
      service.queryLibrary(query({ identification: 'verified', limit: 201 })),
      /Invalid library page/
    );
    assert.deepEqual(seen, []);
  }));

test('unknown completeness includes inconclusive comparisons and absent definitions', () =>
  withLibrary(async (repository, executor) => {
    seed(executor);
    const service = new LibraryService(
      repository,
      {
        async evaluateRoms(ids) {
          return ids.map((id) => (id === 'd' ? result('pending') : result('probable', 'unknown')));
        }
      },
      new SqliteRomRepository(executor)
    );
    const page = await service.queryLibrary(query({ completeness: 'unknown', limit: 4 }));
    assert.equal(page.total, 4);
    assert.deepEqual(
      page.items.map(({ completeness }) => completeness?.status ?? null),
      [null, 'unknown', 'unknown', 'unknown']
    );
    assert.deepEqual(await service.queryLibrary(query({ identification: 'verified' })), {
      items: [],
      total: 0
    });
  }));

test('ROM system assignment preserves physical inventory and rolls back a missing release', () =>
  withLibrary((repository, executor) => {
    seed(executor);
    const roms = new SqliteRomRepository(executor);
    const files = roms.filesForRom('a');
    assert.throws(() => roms.assignSystem('snes', ['a', 'missing']), /ROM not found/);
    assert.equal(repository.findEntry('a')?.systemId, 'nes');
    assert.equal(roms.assignSystem('snes', ['a', 'a']), 1);
    assert.equal(repository.findEntry('a')?.systemId, 'snes');
    assert.deepEqual(roms.filesForRom('a'), files);
    assert.throws(() => roms.assignSystem('../nes', ['a']), /Invalid system ID/);
    assert.throws(() => roms.assignSystem('nes', []), /valid ROM/);
  }));

test('ROM registration and relocation return domain entities without moving physical files', () =>
  withLibrary((_repository, executor) => {
    const root = mkdtempSync(path.join(tmpdir(), 'retrohandler-rom-'));
    try {
      const filename = path.join(root, 'game.nes');
      writeFileSync(filename, 'rom');
      const roms = new SqliteRomRepository(executor);
      const [rom] = roms.register([
        { systemId: 'nes', title: ' Game ', path: root, entryName: 'game.nes', files: [filename] }
      ]);
      assert.ok(rom instanceof Rom);
      const { id } = rom.toData();
      assert.equal(rom.toData().title, 'Game');
      assert.deepEqual(roms.findRom(id)?.toData(), rom.toData());
      renameSync(filename, path.join(root, 'renamed.nes'));
      const moved = roms.relocate(id, root, 'renamed.nes');
      assert.ok(moved instanceof Rom);
      assert.equal(moved.toData().entryName, 'renamed.nes');
      assert.equal(roms.fileDetails(id)[0].availability, 'available');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }));

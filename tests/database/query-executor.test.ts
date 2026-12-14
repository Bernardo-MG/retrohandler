import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import type { LaunchBoxGame } from '../../src/main/plugins/implementations/launchbox/launchbox-types';
import assert from 'node:assert/strict';
import fs, {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';
import {
  QueryExecutor,
  SqlQueryRegistry,
  type DatabaseHandle,
  type Statement
} from '../../src/main/components/sqlite';
import {
  openDatabase,
  SqliteRomSourceRepository,
  SqliteRomRepository,
  SqliteMetadataRepository,
  SqliteIdentificationRepository
} from '../../src/main/database';
import type { GameMetadataInput } from '../../src/contracts/metadata';
import type { LibraryQuery, ScanResult } from '../../src/shared';

const importControl = { signal: new AbortController().signal, reportProgress: () => {} };

function adapt(db: DatabaseSync, onPrepare: (sql: string) => void = () => {}): DatabaseHandle {
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => {
      onPrepare(sql);
      return db.prepare(sql) as Statement;
    },
    transaction: (operation) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const value = operation();
        db.exec('COMMIT');
        return value;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close()
  };
}

function executorFixture(run: (executor: QueryExecutor, prepared: string[]) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-executor-'));
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE records(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    const catalog = path.join(root, 'example.sql');
    writeFileSync(
      catalog,
      [
        '-- name: insert',
        'INSERT INTO records(id, value) VALUES (?, ?);',
        '-- name: find',
        'SELECT value FROM records WHERE id = ?;',
        '-- name: all',
        'SELECT value FROM records ORDER BY id;',
        '-- name: clear',
        'DELETE FROM records;',
        '-- name: template',
        'SELECT {{column}} FROM records;'
      ].join('\n')
    );
    const registry = new SqlQueryRegistry();
    registry.load('example', catalog);
    const prepared: string[] = [];
    run(
      new QueryExecutor(
        adapt(db, (sql) => prepared.push(sql)),
        registry
      ),
      prepared
    );
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
}

test('generic executor reads, writes, binds parameters and caches named statements', () =>
  executorFixture((executor, prepared) => {
    const value = "' OR 1=1 --";
    assert.equal(executor.findOne('example.find', 1), null);
    assert.throws(() => executor.findRequired('example.find', 1), /Expected a database record/);
    assert.equal(executor.execute('example.insert', 1, value), 1);
    assert.equal(executor.execute('example.insert', 2, 'other'), 1);
    assert.equal(executor.findRequired<{ value: string }>('example.find', 1).value, value);
    assert.deepEqual(
      executor.findAll<{ value: string }>('example.all').map((row) => row.value),
      [value, 'other']
    );
    assert.equal(prepared.filter((sql) => sql.includes('WHERE id')).length, 1);
    assert.equal(prepared.filter((sql) => sql.startsWith('INSERT')).length, 1);
    assert.throws(() => executor.findAll('example.template'), /requires explicit fragments/);
    assert.throws(() => executor.findAll('example.missing'), /Unknown SQL statement/);
  }));

test('dynamic SQL is parameterized and is not added to the prepared statement cache', () =>
  executorFixture((executor, prepared) => {
    executor.execute('example.insert', 1, 'one');
    const query = { sql: 'SELECT value FROM records WHERE id = ?' };
    assert.equal(executor.findOne<{ value: string }>(query, 1)?.value, 'one');
    assert.equal(executor.findOne(query, 2), null);
    assert.equal(prepared.filter((sql) => sql === query.sql).length, 2);
  }));

test('executor returns transaction results and rolls back batch and single statement writes', () =>
  executorFixture((executor) => {
    assert.equal(
      executor.transaction(() => executor.execute('example.insert', 1, 'kept')),
      1
    );
    assert.throws(
      () =>
        executor.transaction(() => {
          executor.executeBatch('example.clear');
          executor.execute('example.insert', 2, 'not kept');
          throw new Error('abort');
        }),
      /abort/
    );
    assert.deepEqual(
      executor.findAll<{ value: string }>('example.all').map((row) => row.value),
      ['kept']
    );
    assert.throws(() => executor.executeBatch('example.template'), /requires explicit fragments/);
  }));

test('domain repositories share committed data and artwork references reflect removals immediately', () => {
  const database = openDatabase(':memory:', () => adapt(new DatabaseSync(':memory:')));
  try {
    const romSources = new SqliteRomSourceRepository(database.executor);
    const roms = new SqliteRomRepository(database.executor);
    const metadataRepository = new SqliteMetadataRepository(database.executor);
    const identification = new SqliteIdentificationRepository(database.executor);
    const source = '/roms';
    const scan: ScanResult = {
      source,
      systemId: 'nes',
      scannedAt: '2026-11-25T00:00:00Z',
      ignored: 0,
      games: ['one', 'two'].map((name) => ({
        id: name,
        name,
        systemId: 'nes',
        folder: source,
        filename: `${name}.nes`,
        bytes: 1
      }))
    };
    const query: LibraryQuery = {
      search: '',
      systemId: null,
      sort: 'name',
      descending: false,
      offset: 0,
      limit: 10
    };
    const artworkId = `${'a'.repeat(64)}.png`;
    const metadata: GameMetadataInput = {
      title: 'Curated game',
      description: 'Description',
      released: '',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId
    };
    romSources.saveScan(scan);
    assert.equal(romSources.listRomSources()[0].gameCount, 2);
    assert.equal(roms.queryLibrary(query).total, 2);
    assert.equal(identification.entriesForIdentification('nes').length, 2);
    assert.equal(
      roms.queryLibrary(query).items.find((entry) => entry.filename === 'one.nes')?.metadata,
      null
    );
    assert.deepEqual(metadataRepository.getReferencedArtworkIds(), new Set());
    metadataRepository.saveMetadata('one', metadata);
    metadataRepository.saveMetadata('two', metadata);
    assert.equal(
      roms.queryLibrary(query).items.find((entry) => entry.filename === 'one.nes')?.metadata?.artworkId,
      artworkId
    );
    assert.deepEqual(metadataRepository.getReferencedArtworkIds(), new Set([artworkId]));
    metadataRepository.bulkAssignSystem({ scope: 'filtered', filter: query }, 'snes');
    assert.equal(roms.queryLibrary({ ...query, systemId: 'snes' }).total, 2);
    romSources.removeRomSource(source);
    assert.deepEqual(metadataRepository.getReferencedArtworkIds(), new Set());
    assert.equal(roms.queryLibrary(query).total, 0);
  } finally {
    database.close();
  }
});

test('identification consistently attributes equivalent strongest matches to the same DAT', () => {
  const database = openDatabase(':memory:', () => adapt(new DatabaseSync(':memory:')));
  try {
    const identification = new SqliteIdentificationRepository(database.executor);
    const hashes = {
      sha1: 'a'.repeat(40),
      md5: 'b'.repeat(32),
      crc32: 'c'.repeat(8),
      size: 3,
      modifiedMs: 0
    };
    const entry = {
      game: 'Game',
      file: 'game.nes',
      size: hashes.size,
      sha1: hashes.sha1,
      md5: hashes.md5,
      crc32: hashes.crc32
    };
    for (const name of ['Z DAT', 'A DAT']) {
      identification.importDat({ name, entries: [entry] }, false);
    }
    identification.importDat({ name: '0 weaker DAT', entries: [{ ...entry, sha1: null }] }, false);
    const expected = { status: 'verified', title: 'Game', datName: 'A DAT' };
    assert.deepEqual(identification.matchFingerprint(hashes), expected);
    assert.equal(
      identification.importDat({ name: 'A DAT', entries: [{ ...entry, game: 'Conflicting' }] }, false),
      null
    );
    assert.deepEqual(identification.matchFingerprint(hashes), expected);
    identification.importDat({ name: 'A DAT', entries: [{ ...entry, game: 'Conflicting' }] }, true);
    assert.equal(identification.matchFingerprint(hashes).status, 'ambiguous');
    identification.importDat({ name: 'A DAT', entries: [entry] }, true);
    assert.deepEqual(identification.matchFingerprint(hashes), expected);
  } finally {
    database.close();
  }
});

test('LaunchBox ranks all prefix matches before limiting results and uses the title index', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const defaults = createDefaultSystemCatalogue();
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    let mappings = { nes: ['Nintendo - Entertainment System'] };
    const catalogue = new LaunchBoxDatabase(
      file,
      adapter,
      () => defaults,
      () => mappings
    );
    const game = {
      id: 1,
      title: 'Game',
      platform: 'Other',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const writer = new LaunchBoxDatabase(file, adapter);
    const games: LaunchBoxGame[] = [];
    // More than the old 300-row candidate limit, before any platform matches.
    for (let id = 1; id <= 310; id++) {
      games.push({ ...game, id });
      games.push({ ...game, id: id + 310, title: `Quest A ${id}` });
    }
    for (let id = 1001; id <= 1025; id++) {
      games.push({ ...game, id, platform: 'Nintendo - Entertainment System' });
    }
    games.push({ ...game, id: 2001, title: 'Quest Z', platform: 'NES' });
    games.push({ ...game, id: 2002, title: 'Quest' });
    games.push({ ...game, id: 2003, title: 'Quest', platform: 'NES' });
    games.push({ ...game, id: 2004, title: 'Quest Z', platform: 'NES' });
    games.push({ ...game, id: 2005, title: "A%_! 'Game'" });
    games.push({ ...game, id: 2006, title: "AXY! 'Game'" });
    games.push({ ...game, id: 2007, title: 'Éclair' });
    assert.equal(await writer.write(games, importControl), 652);
    const exact = catalogue.search('  GAME ', 'nes');
    assert.deepEqual(
      exact.map(({ id }) => id),
      Array.from({ length: 20 }, (_, i) => i + 1001)
    );
    assert.equal(exact[0].slug, null);
    assert.deepEqual(
      catalogue
        .search('Quest', 'nes')
        .slice(0, 4)
        .map(({ id }) => id),
      [2003, 2002, 2001, 2004]
    );
    assert.deepEqual(
      catalogue.search('Quest Z', 'nes').map(({ id }) => id),
      [2001, 2004]
    );
    assert.deepEqual(
      catalogue.search("A%_! '", 'nes').map(({ id }) => id),
      [2005]
    );
    assert.deepEqual(
      catalogue.search('Éclair', 'nes').map(({ id }) => id),
      [2007]
    );
    assert.deepEqual(
      catalogue.search('ÉCLAIR', 'nes').map(({ id }) => id),
      [2007]
    );
    assert.deepEqual(catalogue.search('éclair', 'nes'), []);
    assert.deepEqual(catalogue.search('Missing', 'nes'), []);
    assert.throws(() => catalogue.search(' ', 'nes'), /Invalid LaunchBox search/);
    assert.throws(() => catalogue.search('a'.repeat(161), 'nes'), /Invalid LaunchBox search/);
    mappings = { nes: ['Other'] };
    assert.equal(catalogue.search('Game', 'nes')[0].id, 1);
    assert.equal(catalogue.search('Game', '---')[0].id, 1);

    const registry = new SqlQueryRegistry();
    registry.load(
      'launchbox',
      path.join(__dirname, '../../src/main/plugins/implementations/launchbox/sql/read.sql')
    );
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      assert.deepEqual(
        db
          .prepare('PRAGMA table_info(games)')
          .all()
          .map(({ name }) => name),
        ['id', 'title', 'platform', 'released', 'description', 'developer', 'publisher', 'genre']
      );
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 4);
      const plan = db
        .prepare(`EXPLAIN QUERY PLAN ${registry.sql('launchbox.search')}`)
        .all('quest%', 'quest', '["nes"]');
      assert.ok(plan.some((row) => /SEARCH games USING INDEX games_lookup/.test(String(row.detail))));
    } finally {
      db.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox writer publishes only completed catalogues and readers remain independent', async (t) => {
  const defaults = createDefaultSystemCatalogue();
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const catalogue = new LaunchBoxDatabase(file, adapter, () => defaults);
    const writer = new LaunchBoxDatabase(file, adapter);
    assert.throws(() => catalogue.search('Original', 'NES'), /catalogue is missing/);
    assert.throws(() => catalogue.getGame(1), /catalogue is missing/);
    assert.equal(existsSync(file), false);
    const game = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const replacement = { ...game, id: 2, title: 'Replacement' };
    const abort = new AbortController();
    await assert.rejects(
      writer.write([game], {
        signal: abort.signal,
        reportProgress: () => {
          assert.throws(() => catalogue.getGame(1), /catalogue is missing/);
          assert.equal(existsSync(file), false);
          assert.ok(readdirSync(root).some((name) => name.endsWith('.tmp')));
          abort.abort();
        }
      }),
      { name: 'AbortError' }
    );
    assert.deepEqual(readdirSync(root), []);
    assert.equal(await writer.write([game], importControl), 1);
    const original = readFileSync(file);
    const reopened = new LaunchBoxDatabase(file, adapter, () => defaults);
    assert.equal(reopened.getGame(1)?.title, 'Original');
    async function* failingRecords() {
      yield replacement;
      assert.equal(reopened.getGame(1)?.title, 'Original');
      assert.equal(reopened.getGame(2), null);
      assert.deepEqual(readFileSync(file), original);
      await assert.rejects(writer.write([game], importControl), /already in progress/);
      throw new Error('Malformed input');
    }
    await assert.rejects(writer.write(failingRecords(), importControl), /Malformed input/);
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
    await assert.rejects(writer.write([], importControl), /no usable game records/);
    assert.deepEqual(readFileSync(file), original);
    const controller = new AbortController();
    const progress: number[] = [];
    await assert.rejects(
      writer.write(
        Array.from({ length: 501 }, (_, id) => ({ ...game, id: id + 2 })),
        {
          signal: controller.signal,
          reportProgress: ({ processed }) => {
            progress.push(processed);
            controller.abort();
          }
        }
      ),
      { name: 'AbortError' }
    );
    assert.deepEqual(progress, [500]);
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
    const sidecar = `${file}-wal`;
    await assert.rejects(
      writer.write([replacement], {
        ...importControl,
        reportProgress: () => writeFileSync(sidecar, 'existing journal')
      }),
      /cannot be accessed safely/
    );
    assert.deepEqual(readFileSync(file), original);
    assert.equal(readFileSync(sidecar, 'utf8'), 'existing journal');
    assert.deepEqual(readdirSync(root).sort(), ['launchbox.sqlite', 'launchbox.sqlite-wal']);
    await assert.rejects(writer.write([replacement], importControl), /cannot be accessed safely/);
    rmSync(sidecar);
    const rename = t.mock.method(fs, 'renameSync', () => {
      throw new Error('Simulated replacement failure');
    });
    try {
      await assert.rejects(writer.write([replacement], importControl), /Simulated replacement failure/);
      assert.equal(rename.mock.callCount(), 1);
    } finally {
      rename.mock.restore();
    }
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
    assert.equal(reopened.getGame(1)?.title, 'Original');
    assert.equal(
      await writer.write([replacement, { ...replacement, title: 'Updated replacement' }], importControl),
      1
    );
    assert.equal(reopened.getGame(1), null);
    assert.equal(reopened.getGame(2)?.title, 'Updated replacement');
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('obsolete WAL catalogues can be rebuilt without opening them or touching their journals', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const old = new DatabaseSync(file);
    try {
      old.exec(
        'PRAGMA journal_mode = WAL; CREATE TABLE launchbox_games (title TEXT); PRAGMA user_version = 1;'
      );
      old.exec("INSERT INTO launchbox_games VALUES ('Previous catalogue')");
    } finally {
      old.close();
    }
    const original = readFileSync(file);
    const defaults = createDefaultSystemCatalogue();
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const storage = new LaunchBoxDatabase(file, adapter);
    const catalogue = new LaunchBoxDatabase(file, adapter, () => defaults);
    assert.equal(storage.getCatalogueStatus(), 'incompatible');
    assert.throws(() => catalogue.getGame(1), /WAL database/);
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
    assert.deepEqual(readFileSync(file), original);
    const writer = new LaunchBoxDatabase(file, adapter);
    assert.equal(
      await writer.write(
        [
          {
            id: 1,
            title: 'Replacement',
            platform: 'NES',
            released: '',
            description: '',
            developer: '',
            publisher: '',
            genre: ''
          }
        ],
        importControl
      ),
      1
    );
    assert.equal(catalogue.getGame(1)?.title, 'Replacement');
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('repositories resolve system IDs and rank metadata using their own current catalogue', async () => {
  const native = new DatabaseSync(':memory:');
  const defaults = createDefaultSystemCatalogue();
  let current = defaults;
  const database = openDatabase(':memory:', () => adapt(native));
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-'));
  try {
    const systems = () => current;
    const romSources = new SqliteRomSourceRepository(database.executor);
    const metadata = new SqliteMetadataRepository(database.executor);
    const mappings = () => ({ custom: ['Mapped platform'] });
    const file = path.join(root, 'launchbox.sqlite');
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const launchBox = new LaunchBoxDatabase(file, adapter, systems, mappings);
    const isolated = new LaunchBoxDatabase(file, adapter, () => defaults, mappings);
    const source = '/roms';
    const scan: ScanResult = {
      source,
      systemId: 'custom',
      scannedAt: '2026-11-25T00:00:00Z',
      ignored: 0,
      games: [
        {
          id: 'game',
          name: 'Game',
          systemId: 'custom',
          folder: source,
          filename: 'Game.custom',
          bytes: 1
        }
      ]
    };
    const selection = { scope: 'selected' as const, targets: [{ romId: 'game' }] };
    const storedSystem = () => native.prepare('SELECT system_id FROM rom_sources').get()?.system_id;
    const storedOverride = () =>
      native.prepare('SELECT system_override_id FROM rom_metadata').get()?.system_override_id;
    const game = {
      id: 1,
      title: 'Game',
      platform: 'Other platform',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const writer = new LaunchBoxDatabase(file, adapter);
    assert.equal(
      await writer.write([game, { ...game, id: 2, platform: 'Mapped platform' }], importControl),
      2
    );
    assert.equal(launchBox.search('Game', 'Custom system')[0].id, 1);

    current = new SystemCatalogue({
      systems: [{ id: 'custom', name: 'Custom system', manufacturer: null, extensions: ['.custom'] }]
    });
    romSources.saveScan(scan);
    metadata.bulkAssignSystem(selection, 'custom');
    assert.equal(storedSystem(), 'custom');
    assert.equal(storedOverride(), 'custom');
    assert.equal(launchBox.search('Game', 'Custom system')[0].id, 2);
    assert.equal(isolated.search('Game', 'Custom system')[0].id, 1);
  } finally {
    database.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox reuses SQL resources but opens and validates each published catalogue anew', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-registry-'));
  const load = t.mock.method(SqlQueryRegistry.prototype, 'load');
  const defaults = createDefaultSystemCatalogue();
  let reads = 0;
  let closed = 0;
  const adapter = (filename: string, readOnly: boolean) => {
    const handle = adapt(new DatabaseSync(filename, { readOnly }));
    if (readOnly) {
      reads++;
      const close = handle.close;
      handle.close = () => {
        close();
        closed++;
      };
    }
    return handle;
  };
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const repository = new LaunchBoxDatabase(file, adapter, () => defaults);
    const writer = new LaunchBoxDatabase(file, adapter);
    const game = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    assert.throws(() => repository.search('Original', 'NES'), /catalogue is missing/);
    assert.equal(load.mock.callCount(), 6);
    await writer.write([game], importControl);
    assert.equal(repository.getGame(1)?.title, 'Original');
    assert.equal(repository.search('Original', 'NES').length, 1);
    await writer.write([{ ...game, title: 'Replacement' }], importControl);
    assert.equal(repository.getGame(1)?.title, 'Replacement');
    assert.deepEqual(repository.search('Original', 'NES'), []);
    assert.deepEqual(
      load.mock.calls.map(({ arguments: args }) => path.basename(String(args[1]))),
      ['read.sql', 'write.sql', 'schema.sql', 'read.sql', 'write.sql', 'schema.sql']
    );
    assert.equal(reads, 4);
    assert.equal(closed, reads);
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA user_version = 999');
    } finally {
      db.close();
    }
    assert.throws(() => repository.getGame(1), /Unsupported LaunchBox catalogue schema/);
    assert.equal(reads, 5);
    assert.equal(closed, reads);
    assert.equal(load.mock.callCount(), 6);
  } finally {
    load.mock.restore();
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox availability distinguishes missing, incompatible, invalid and available catalogues without modifying them', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-status-'));
  try {
    const directory = path.join(root, 'plugin');
    const file = path.join(directory, 'launchbox.sqlite');
    let opened = 0;
    let closed = 0;
    const adapter = (filename: string, readOnly: boolean) => {
      const handle = adapt(new DatabaseSync(filename, { readOnly }));
      if (readOnly) {
        opened++;
        const close = handle.close;
        handle.close = () => {
          close();
          closed++;
        };
      }
      return handle;
    };
    const storage = new LaunchBoxDatabase(file, adapter);
    const repository = new LaunchBoxDatabase(file, adapter, createDefaultSystemCatalogue);
    const writer = new LaunchBoxDatabase(file, adapter);
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };

    assert.equal(storage.getCatalogueStatus(), 'missing');
    assert.throws(() => repository.search('Original', 'nes'), /catalogue is missing/);
    assert.equal(existsSync(directory), false);
    assert.equal(opened, 0);

    await writer.write([game], importControl);
    assert.equal(storage.getCatalogueStatus(), 'available');
    assert.deepEqual(repository.search('No match', 'nes'), []);
    assert.equal(repository.getGame(1)?.title, 'Original');
    const original = readFileSync(file);
    assert.equal(opened, closed);

    // Status remains available for the published file during a replacement, even if it fails.
    const cancellation = new AbortController();
    await assert.rejects(
      writer.write([{ ...game, title: 'Replacement' }], {
        signal: cancellation.signal,
        reportProgress: () => {
          assert.equal(storage.getCatalogueStatus(), 'available');
          assert.equal(repository.getGame(1)?.title, 'Original');
          cancellation.abort();
        }
      }),
      { name: 'AbortError' }
    );
    assert.equal(storage.getCatalogueStatus(), 'available');
    assert.deepEqual(readFileSync(file), original);

    const old = new DatabaseSync(file);
    try {
      old.exec('PRAGMA user_version = 2');
    } finally {
      old.close();
    }
    const obsolete = readFileSync(file);
    assert.equal(storage.getCatalogueStatus(), 'incompatible');
    assert.throws(() => repository.search('Original', 'nes'), /Unsupported LaunchBox catalogue schema/);
    assert.deepEqual(readFileSync(file), obsolete);
    assert.equal(opened, closed);
    await writer.write([game], importControl);
    assert.equal(storage.getCatalogueStatus(), 'available');

    // A current version with missing schema objects is invalid, not merely incompatible.
    const invalid = new DatabaseSync(file);
    try {
      invalid.exec('DROP INDEX games_lookup');
    } finally {
      invalid.close();
    }
    const malformedSchema = readFileSync(file);
    assert.equal(storage.getCatalogueStatus(), 'invalid');
    assert.throws(() => repository.getGame(1), /no such index/);
    assert.deepEqual(readFileSync(file), malformedSchema);
    assert.equal(opened, closed);
    await writer.write([game], importControl);

    const wrongColumns = new DatabaseSync(file);
    try {
      wrongColumns.exec('ALTER TABLE games DROP COLUMN description');
    } finally {
      wrongColumns.close();
    }
    assert.equal(storage.getCatalogueStatus(), 'invalid');
    assert.throws(() => repository.getGame(1), /no such column/);
    assert.equal(opened, closed);
    await writer.write([game], importControl);

    const beforeUnsafe = opened;
    writeFileSync(`${file}-wal`, 'journal');
    const published = readFileSync(file);
    assert.equal(storage.getCatalogueStatus(), 'invalid');
    assert.throws(() => repository.getGame(1), /cannot be accessed safely/);
    assert.deepEqual(readFileSync(file), published);
    assert.equal(readFileSync(`${file}-wal`, 'utf8'), 'journal');
    assert.equal(opened, beforeUnsafe);
    rmSync(`${file}-wal`);

    writeFileSync(file, 'not a database');
    assert.equal(storage.getCatalogueStatus(), 'invalid');
    assert.throws(() => repository.getGame(1), /not a database|malformed/i);
    assert.equal(readFileSync(file, 'utf8'), 'not a database');
    assert.equal(opened, closed);
    await writer.write([game], importControl);
    assert.equal(storage.getCatalogueStatus(), 'available');
    assert.equal(opened, closed);
    assert.deepEqual(readdirSync(directory), ['launchbox.sqlite']);
    rmSync(file);
    assert.equal(storage.getCatalogueStatus(), 'missing');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox publishes HTTP validators together with the catalogue and discards failed updates', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-refresh-info-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const writer = new LaunchBoxDatabase(file, adapter);
    const storage = new LaunchBoxDatabase(file, adapter);
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const validator = {
      url: 'https://gamesdb.launchbox-app.com/Metadata.zip',
      etag: '"v1"',
      lastModified: null
    };
    assert.equal(storage.refreshInfo(), null);
    await writer.write([game], importControl, validator);
    assert.deepEqual(storage.refreshInfo(), { count: 1, validator });
    const original = readFileSync(file);
    const next = { ...validator, etag: '"v2"' };
    const cancellation = new AbortController();
    await assert.rejects(
      writer.write(
        [game],
        {
          signal: cancellation.signal,
          reportProgress: () => cancellation.abort()
        },
        next
      ),
      { name: 'AbortError' }
    );
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(storage.refreshInfo(), { count: 1, validator });
    await writer.write([game, { ...game, id: 2 }], importControl, next);
    assert.deepEqual(storage.refreshInfo(), { count: 2, validator: next });
    await writer.write([game], importControl);
    assert.deepEqual(storage.refreshInfo(), { count: 1, validator: null });
    const old = new DatabaseSync(file);
    try {
      old.exec('PRAGMA user_version = 3');
    } finally {
      old.close();
    }
    assert.equal(storage.getCatalogueStatus(), 'incompatible');
    assert.equal(storage.refreshInfo(), null);
    rmSync(file);
    assert.equal(storage.refreshInfo(), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox startup recovery removes only recognized abandoned temporary files', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-recovery-'));
  try {
    const directory = path.join(root, 'plugin');
    const file = path.join(directory, 'launchbox.sqlite');
    assert.equal(new LaunchBoxDatabase(file).getCatalogueStatus(), 'missing');
    assert.equal(existsSync(directory), false);
    mkdirSync(directory);
    const temporary = 'launchbox.sqlite.00000000-0000-4000-8000-000000000001.tmp';
    const orphanJournal = 'launchbox.sqlite.00000000-0000-4000-8000-000000000002.tmp-journal';
    const abandoned = [
      temporary,
      `${temporary}-wal`,
      `${temporary}-shm`,
      `${temporary}-journal`,
      orphanJournal
    ];
    const retained = [
      'launchbox.sqlite',
      'launchbox.sqlite-wal',
      'launchbox.sqlite-shm',
      'launchbox.sqlite-journal',
      'launchbox.sqlite.backup.tmp',
      `${temporary}.bak`,
      `other-${temporary}`,
      'launchbox.sqlite.00000000-0000-1000-8000-000000000001.tmp'
    ];
    for (const name of [...abandoned, ...retained]) {
      writeFileSync(path.join(directory, name), name);
    }
    const nested = 'launchbox.sqlite.00000000-0000-4000-8000-000000000003.tmp';
    mkdirSync(path.join(directory, nested));
    writeFileSync(path.join(directory, nested, 'retain'), 'nested');
    assert.equal(new LaunchBoxDatabase(file).getCatalogueStatus(), 'invalid');
    assert.equal(new LaunchBoxDatabase(file).getCatalogueStatus(), 'invalid');
    assert.deepEqual(readdirSync(directory).sort(), [...retained, nested].sort());
    for (const name of retained) {
      assert.equal(readFileSync(path.join(directory, name), 'utf8'), name);
    }
    assert.equal(readFileSync(path.join(directory, nested, 'retain'), 'utf8'), 'nested');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox recovery refuses a redirected catalogue directory without failing construction', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-recovery-'));
  try {
    const outside = path.join(root, 'outside');
    mkdirSync(outside);
    const temporary = path.join(outside, 'launchbox.sqlite.00000000-0000-4000-8000-000000000001.tmp');
    writeFileSync(temporary, 'retain');
    const link = path.join(root, 'plugin');
    symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    const warn = t.mock.method(console, 'warn', () => {});
    const writer = new LaunchBoxDatabase(path.join(link, 'launchbox.sqlite'));
    assert.equal(warn.mock.callCount(), 1);
    assert.equal(writer.getCatalogueStatus(), 'invalid');
    assert.equal(readFileSync(temporary, 'utf8'), 'retain');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox reads and writes refuse redirected catalogue directories', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-directory-'));
  try {
    const outside = path.join(root, 'outside');
    mkdirSync(outside);
    const file = path.join(outside, 'launchbox.sqlite');
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    await new LaunchBoxDatabase(file, adapter).write([game], importControl);
    const original = readFileSync(file);
    const link = path.join(root, 'plugin');
    symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    const redirected = path.join(link, 'launchbox.sqlite');
    const storage = new LaunchBoxDatabase(redirected, adapter);
    const repository = new LaunchBoxDatabase(redirected, adapter, createDefaultSystemCatalogue);
    assert.equal(storage.getCatalogueStatus(), 'invalid');
    assert.equal(storage.refreshInfo(), null);
    assert.throws(() => repository.getGame(1), /redirected/);
    assert.throws(() => repository.search('Original', 'NES'), /redirected/);
    const writer = new LaunchBoxDatabase(redirected, adapter);
    await assert.rejects(writer.write([{ ...game, title: 'Replacement' }], importControl), /redirected/);
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readdirSync(outside), ['launchbox.sqlite']);
    // Missing descendants must not be created through a redirected ancestor either.
    const nested = path.join(link, 'nested', 'launchbox.sqlite');
    assert.equal(new LaunchBoxDatabase(nested, adapter).getCatalogueStatus(), 'invalid');
    await assert.rejects(new LaunchBoxDatabase(nested, adapter).write([game], importControl), /redirected/);
    assert.equal(existsSync(path.join(outside, 'nested')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox publication and cleanup refuse a changed catalogue directory', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-directory-'));
  try {
    for (const redirected of [false, true]) {
      const directory = path.join(root, redirected ? 'redirected' : 'replaced');
      const moved = `${directory}-old`;
      const outside = `${directory}-outside`;
      mkdirSync(directory);
      mkdirSync(outside);
      const file = path.join(directory, 'launchbox.sqlite');
      const game: LaunchBoxGame = {
        id: 1,
        title: 'Original',
        platform: 'NES',
        released: '',
        description: '',
        developer: '',
        publisher: '',
        genre: ''
      };
      const adapter = (filename: string, readOnly: boolean) =>
        adapt(new DatabaseSync(filename, { readOnly }));
      await new LaunchBoxDatabase(file, adapter).write([game], importControl);
      const original = readFileSync(file);
      let temporary = '';
      const writer = new LaunchBoxDatabase(file, (filename, readOnly) => {
        const handle = adapter(filename, readOnly);
        const close = handle.close;
        handle.close = () => {
          close();
          temporary = path.basename(filename);
          fs.renameSync(directory, moved);
          if (redirected) {
            symlinkSync(outside, directory, process.platform === 'win32' ? 'junction' : 'dir');
          } else {
            mkdirSync(directory);
          }
          writeFileSync(path.join(directory, temporary), 'unrelated temporary file');
          writeFileSync(path.join(directory, 'launchbox.sqlite'), 'unrelated catalogue');
        };
        return handle;
      });
      await assert.rejects(
        writer.write([{ ...game, title: 'Replacement' }], importControl),
        /redirected|directory changed/
      );
      assert.ok(temporary);
      assert.deepEqual(readFileSync(path.join(moved, 'launchbox.sqlite')), original);
      assert.equal(readFileSync(path.join(directory, temporary), 'utf8'), 'unrelated temporary file');
      assert.equal(readFileSync(path.join(directory, 'launchbox.sqlite'), 'utf8'), 'unrelated catalogue');
      assert.equal(existsSync(path.join(moved, temporary)), true);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox publication and cleanup refuse a substituted temporary database', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-file-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    await new LaunchBoxDatabase(file, adapter).write([game], importControl);
    const original = readFileSync(file);
    let temporary = '';
    const writer = new LaunchBoxDatabase(file, (filename, readOnly) => {
      const handle = adapter(filename, readOnly);
      const close = handle.close;
      handle.close = () => {
        close();
        temporary = filename;
        fs.renameSync(filename, path.join(root, 'original-temp'));
        // A different but structurally valid SQLite database must not be published or deleted.
        fs.copyFileSync(file, filename);
      };
      return handle;
    });
    await assert.rejects(
      writer.write([{ ...game, title: 'Replacement' }], importControl),
      /File identity changed/
    );
    assert.ok(temporary);
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readFileSync(temporary), original);
    assert.ok(existsSync(path.join(root, 'original-temp')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox leaves an unexpected temporary sidecar for exclusive startup recovery', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-sidecar-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    await new LaunchBoxDatabase(file, adapter).write([game], importControl);
    const original = readFileSync(file);
    let temporary = '';
    const writer = new LaunchBoxDatabase(file, (filename, readOnly) => {
      const handle = adapter(filename, readOnly);
      const close = handle.close;
      handle.close = () => {
        close();
        temporary = filename;
        writeFileSync(`${filename}-wal`, 'unexpected sidecar');
      };
      return handle;
    });
    await assert.rejects(
      writer.write([{ ...game, title: 'Replacement' }], importControl),
      /cannot be accessed safely/
    );
    assert.deepEqual(readFileSync(file), original);
    assert.ok(existsSync(temporary));
    assert.equal(readFileSync(`${temporary}-wal`, 'utf8'), 'unexpected sidecar');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox recovery skips linked temporary files', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-recovery-'));
  try {
    const directory = path.join(root, 'plugin');
    mkdirSync(directory);
    const outside = path.join(root, 'outside');
    writeFileSync(outside, 'retain');
    const link = path.join(directory, 'launchbox.sqlite.00000000-0000-4000-8000-000000000001.tmp');
    symlinkSync(outside, link, 'file');
    assert.equal(
      new LaunchBoxDatabase(path.join(directory, 'launchbox.sqlite')).getCatalogueStatus(),
      'missing'
    );
    assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
    assert.equal(readFileSync(outside, 'utf8'), 'retain');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox writing yields to queued searches and cancellation without publishing partial records', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-yield-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const adapter = (filename: string, readOnly: boolean) => adapt(new DatabaseSync(filename, { readOnly }));
    const writer = new LaunchBoxDatabase(file, adapter);
    const repository = writer;
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    await writer.write([game], importControl);
    const original = readFileSync(file);
    const controller = new AbortController();
    let produced = 0;
    function* records() {
      for (let id = 2; id <= 5001; id++) {
        produced++;
        yield { ...game, id, title: 'Replacement' };
      }
    }
    const writing = writer.write(records(), { ...importControl, signal: controller.signal });
    const interrupt = new Promise<void>((resolve, reject) => {
      setImmediate(() => {
        try {
          assert.equal(produced, 500);
          assert.equal(repository.search('Original', 'NES')[0]?.id, 1);
          assert.deepEqual(repository.search('Replacement', 'NES'), []);
          assert.ok(readdirSync(root).some((name) => name.endsWith('.tmp')));
          resolve();
        } catch (error) {
          reject(error);
        } finally {
          controller.abort();
        }
      });
    });
    await Promise.all([assert.rejects(writing, { name: 'AbortError' }), interrupt]);
    assert.equal(produced, 500);
    assert.deepEqual(readFileSync(file), original);
    assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LaunchBox cancellation queued during commit or integrity checking prevents publication', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-catalogue-finalize-'));
  try {
    const file = path.join(root, 'launchbox.sqlite');
    const game: LaunchBoxGame = {
      id: 1,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    };
    const initial = new LaunchBoxDatabase(file, (filename, readOnly) =>
      adapt(new DatabaseSync(filename, { readOnly }))
    );
    await initial.write([game], importControl);
    const original = readFileSync(file);
    for (const phase of ['commit', 'integrity'] as const) {
      const controller = new AbortController();
      let queued = false;
      const writer = new LaunchBoxDatabase(file, (filename, readOnly) => {
        const queueCancellation = () => {
          queued = true;
          setImmediate(() => controller.abort());
        };
        const handle = adapt(new DatabaseSync(filename, { readOnly }), (sql) => {
          if (phase === 'integrity' && sql === 'PRAGMA quick_check;') {
            queueCancellation();
          }
        });
        const exec = handle.exec;
        handle.exec = (sql) => {
          exec(sql);
          if (phase === 'commit' && sql === 'COMMIT;') {
            queueCancellation();
          }
        };
        return handle;
      });
      await assert.rejects(
        writer.write([{ ...game, title: 'Replacement' }], { ...importControl, signal: controller.signal }),
        { name: 'AbortError' }
      );
      assert.equal(queued, true);
      assert.deepEqual(readFileSync(file), original);
      assert.deepEqual(readdirSync(root), ['launchbox.sqlite']);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

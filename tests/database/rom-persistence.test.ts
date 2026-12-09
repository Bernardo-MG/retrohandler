import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  openDatabase,
  SqliteRomSourceRepository,
  SqliteIdentificationRepository,
  SqliteMetadataRepository,
  SqliteRomRepository
} from '../../src/main/database';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';
import { romId } from '../../src/main/rom/rom-identity';
import type { GameMetadataInput } from '../../src/contracts/metadata';
import type { LibraryQuery, ScanResult } from '../../src/shared';

function adapter(file: string): DatabaseHandle {
  const db = new DatabaseSync(file);
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close()
  };
}

const source = '/offline/roms';
const filename = 'Mario (USA).NES';
const firstFolder = `${source}/first`;
const secondFolder = `${source}/second`;
const firstId = romId(source, firstFolder, filename);
const secondId = romId(source, secondFolder, filename);
const query: LibraryQuery = {
  search: '',
  systemId: null,
  sort: 'name',
  descending: false,
  offset: 0,
  limit: 20
};
const hashes = { size: 3, modifiedMs: 42, crc32: 'a'.repeat(8), md5: 'b'.repeat(32), sha1: 'c'.repeat(40) };
const metadata: GameMetadataInput = {
  title: 'Saved title',
  description: 'Saved description',
  released: '1992',
  developer: 'Studio',
  publisher: '',
  genre: 'Action',
  provider: 'manual',
  providerId: null,
  providerSlug: null,
  artworkId: `${'d'.repeat(64)}.png`,
  systemOverride: 'snes'
};
const scan: ScanResult = {
  source,
  systemId: 'nes',
  ignored: 0,
  scannedAt: '2026-01-01',
  games: [firstFolder, secondFolder].map((folder) => ({
    id: romId(source, folder, filename),
    name: 'Mario',
    systemId: 'nes',
    folder,
    filename,
    bytes: 3
  }))
};

function fixture(run: (file: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-rom-persistence-'));
  try {
    run(path.join(root, 'retrohandler.sqlite'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function withDatabase(file: string, run: (db: DatabaseSync) => void): void {
  const db = new DatabaseSync(file);
  try {
    run(db);
  } finally {
    db.close();
  }
}

function withRepositories(
  file: string,
  run: (store: {
    romSources: SqliteRomSourceRepository;
    identification: SqliteIdentificationRepository;
    metadata: SqliteMetadataRepository;
    roms: SqliteRomRepository;
  }) => void
): void {
  const db = openDatabase(file, adapter);
  try {
    run({
      romSources: new SqliteRomSourceRepository(db.executor),
      identification: new SqliteIdentificationRepository(db.executor),
      metadata: new SqliteMetadataRepository(db.executor),
      roms: new SqliteRomRepository(db.executor)
    });
  } finally {
    db.close();
  }
}

function assertSchema(file: string): void {
  withDatabase(file, (db) => {
    assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 1);
    const columns = db
      .prepare('PRAGMA table_info(rom_files)')
      .all()
      .map((row) => row.name);
    assert.deepEqual(columns, ['id', 'source_id', 'folder', 'filename', 'name', 'bytes']);
    for (const table of ['rom_metadata', 'rom_identifications']) {
      const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${table})`).all();
      assert.equal(foreignKeys.length, 1);
      assert.equal(foreignKeys[0].from, 'rom_id');
      assert.equal(foreignKeys[0].to, 'id');
      assert.equal(foreignKeys[0].on_delete, 'CASCADE');
    }
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
  });
}

test('ROM locations and source membership are independent; rescans preserve ID-based metadata', () =>
  fixture((file) => {
    withRepositories(file, ({ romSources, roms, metadata: store, identification }) => {
      romSources.saveScan(scan);
      const overlapping = { ...scan.games[0], id: romId(firstFolder, firstFolder, filename) };
      romSources.saveScan({ ...scan, source: firstFolder, games: [overlapping] });
      assert.equal(roms.queryLibrary(query).total, 3);
      assert.equal(new Set(roms.queryLibrary(query).items.map((game) => game.id)).size, 3);
      assert.deepEqual(
        roms.queryLibrary({ ...query, systemId: 'nes', search: 'second' }).items.map((game) => game.id),
        [secondId]
      );
      store.saveMetadata(firstId, metadata);
      identification.saveIdentification([
        { romId: firstId, status: 'verified', title: 'Matched', datName: 'DAT', fingerprint: hashes }
      ]);
      romSources.saveScan({ ...scan, games: [{ ...scan.games[0], bytes: 5 }, scan.games[1]] });
      const first = roms.queryLibrary(query).items.find((game) => game.id === firstId)!;
      assert.equal(first.filename, filename);
      assert.equal(first.folder, firstFolder);
      assert.equal(first.bytes, 5);
      assert.equal(first.metadata?.title, metadata.title);
      assert.equal(first.identificationStatus, 'pending');
      assert.equal(identification.cachedFingerprint(firstId, hashes.size, hashes.modifiedMs), null);
      assert.equal(roms.queryLibrary(query).items.find((game) => game.id === secondId)?.metadata, null);
      assert.equal(roms.queryLibrary(query).items.find((game) => game.id === overlapping.id)?.metadata, null);
      assert.deepEqual(
        roms.selectExportEntries('snes').map((entry) => entry.id),
        [firstId]
      );
      assert.equal(roms.selectExportEntries(null).length, 3);
      romSources.removeRomSource(source);
      assert.equal(roms.queryLibrary(query).total, 1);
      assert.equal(store.getReferencedArtworkIds().size, 0);
      assert.equal(identification.cachedFingerprint(firstId, hashes.size, hashes.modifiedMs), null);
    });
    assertSchema(file);
  }));

test('library and identification return stable system IDs and library filters use effective IDs', () =>
  fixture((file) => {
    const db = openDatabase(file, adapter);
    try {
      const sources = new SqliteRomSourceRepository(db.executor);
      const roms = new SqliteRomRepository(db.executor);
      const identification = new SqliteIdentificationRepository(db.executor);
      const metadataRepository = new SqliteMetadataRepository(db.executor);
      sources.saveScan(scan);
      assert.equal(sources.listRomSources()[0].systemId, 'nes');
      assert.equal(roms.queryLibrary({ ...query, systemId: 'nes' }).total, 2);
      assert.equal(roms.queryLibrary(query).items[0].systemId, 'nes');
      assert.deepEqual(
        roms.listSystems().map((row) => ({ ...row })),
        [{ systemId: 'nes', count: 2 }]
      );
      metadataRepository.bulkAssignSystem({ scope: 'selected', targets: [{ romId: firstId }] }, 'snes');
      assert.equal(roms.queryLibrary({ ...query, systemId: 'nes' }).total, 1);
      assert.equal(roms.queryLibrary({ ...query, systemId: 'snes' }).total, 1);
      assert.deepEqual(
        roms.listSystems().map((row) => ({ ...row })),
        [
          { systemId: 'nes', count: 1 },
          { systemId: 'snes', count: 1 }
        ]
      );
      assert.deepEqual(
        identification.entriesForIdentification('nes').map((entry) => entry.systemId),
        ['nes']
      );
      assert.deepEqual(
        identification.entriesForIdentification('snes').map((entry) => entry.source),
        [source]
      );
    } finally {
      db.close();
    }
  }));

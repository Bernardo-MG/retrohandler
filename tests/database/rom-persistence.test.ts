import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { DatabaseConnection } from '../../src/main/database/database-connection';
import { createCollectionRepository } from '../../src/main/database/repositories/collections';
import { createIdentificationRepository } from '../../src/main/database/repositories/identification';
import { createMetadataRepository } from '../../src/main/database/repositories/metadata';
import { createRomRepository } from '../../src/main/database/repositories/roms';
import type { DatabaseHandle, Statement } from '../../src/main/database/sql/types';
import { romId } from '../../src/main/rom/rom-identity';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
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
  source: null,
  search: '',
  system: null,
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
  systemOverride: 'SNES'
};
const scan: ScanResult = {
  source,
  ignored: 0,
  scannedAt: '2026-01-01',
  games: [firstFolder, secondFolder].map((folder) => ({
    id: romId(source, folder, filename),
    name: 'Mario',
    system: 'NES',
    folder,
    filename,
    bytes: 3
  }))
};

function fixture(run: (file: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-rom-persistence-'));
  try {
    run(path.join(root, 'library.sqlite'));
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
    collections: ReturnType<typeof createCollectionRepository>;
    identification: ReturnType<typeof createIdentificationRepository>;
    metadata: ReturnType<typeof createMetadataRepository>;
    roms: ReturnType<typeof createRomRepository>;
  }) => void
): void {
  const db = DatabaseConnection.open(file, adapter);
  const catalogue = createDefaultSystemCatalogue();
  try {
    run({
      collections: createCollectionRepository(db, () => catalogue),
      identification: createIdentificationRepository(db),
      metadata: createMetadataRepository(db, () => catalogue),
      roms: createRomRepository(db)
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
    assert.deepEqual(columns, [
      'id',
      'collection_id',
      'folder',
      'filename',
      'name',
      'system',
      'system_id',
      'bytes'
    ]);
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

test('ROM locations and collection membership are independent; rescans preserve ID-based metadata', () =>
  fixture((file) => {
    withRepositories(file, ({ collections, roms, metadata: store, identification }) => {
      collections.saveScan(scan);
      const overlapping = { ...scan.games[0], id: romId(firstFolder, firstFolder, filename) };
      collections.saveScan({ ...scan, source: firstFolder, games: [overlapping] });
      assert.equal(roms.queryLibrary(query).total, 3);
      assert.equal(new Set(roms.queryLibrary(query).items.map((game) => game.id)).size, 3);
      assert.deepEqual(
        roms.queryLibrary({ ...query, source, search: 'second' }).items.map((game) => game.id),
        [secondId]
      );
      store.saveMetadata(firstId, metadata);
      identification.saveIdentification([
        { romId: firstId, status: 'verified', title: 'Matched', datName: 'DAT', fingerprint: hashes }
      ]);
      collections.saveScan({ ...scan, games: [{ ...scan.games[0], bytes: 5 }, scan.games[1]] });
      const first = roms.queryLibrary(query).items.find((game) => game.id === firstId)!;
      assert.equal(first.filename, filename);
      assert.equal(first.folder, firstFolder);
      assert.equal(first.bytes, 5);
      assert.equal(first.metadata?.title, metadata.title);
      assert.equal(first.identificationStatus, 'verified');
      assert.equal(roms.queryLibrary(query).items.find((game) => game.id === secondId)?.metadata, null);
      assert.equal(roms.queryLibrary(query).items.find((game) => game.id === overlapping.id)?.metadata, null);
      collections.removeCollection(source);
      assert.equal(roms.queryLibrary(query).total, 1);
      assert.equal(store.getReferencedArtworkIds().size, 0);
      assert.equal(identification.cachedFingerprint(firstId, hashes.size, hashes.modifiedMs), null);
    });
    assertSchema(file);
  }));

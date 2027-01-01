import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import { SqliteDatCatalogueRepository } from '../../src/main/database/repositories/dat-catalogue';
import { SqliteIdentificationReader } from '../../src/main/database/repositories/identification-reader';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

const hash = 'a'.repeat(40);
const definition = {
  name: 'Catalogue',
  games: [
    {
      name: 'Release',
      parent: null,
      entries: [{ filename: 'a', fingerprints: [{ algorithm: 'sha1' as const, hash }] }]
    }
  ]
};

test('DAT import and ROM inspection refresh matches within their respective transactions', () => {
  const registry = new SqlQueryRegistry();
  const database = path.resolve(__dirname, '../../src/main/database');
  registry.load('librarySchema', path.join(database, 'schema/library.sql'));
  registry.load('identification', path.join(database, 'queries/identification.sql'));
  registry.load('rom-validation', path.join(database, 'queries/rom-validation.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.executeBatch('librarySchema.create');
    executor.execute({
      sql: "INSERT INTO roms (id, system_id, title, path, entry_name) VALUES ('rom', 'nes', 'Release', '/roms', 'a')"
    });
    executor.execute({
      sql: "INSERT INTO rom_files (rom_id, relative_path, filename, bytes, modified_at) VALUES ('rom', '.', 'a', 1, 1)"
    });
    const reader = new SqliteIdentificationReader(executor);
    const catalogues = new SqliteDatCatalogueRepository(executor);
    const roms = new SqliteRomRepository(executor);
    const target = reader.targetsForRom('rom')[0];
    const inspection = {
      bytes: 1,
      modifiedAt: 1,
      status: 'inspected' as const,
      contents: [{ entryPath: null, bytes: 1, fingerprints: [{ algorithm: 'sha1' as const, hash }] }]
    };
    roms.saveInspection(target, inspection);
    assert.equal(reader.matchesForRom('rom').length, 0);
    const receipt = catalogues.importDat(definition, 'nes', false)!;
    assert.equal(reader.matchesForRom('rom').length, 1);
    assert.deepEqual(reader.targetsForRoms(['rom', 'absent']), reader.targetsForRom('rom'));
    assert.deepEqual(reader.contentsForRoms(['rom', 'absent']), reader.contentsForRom('rom'));
    assert.deepEqual(reader.matchesForRoms(['rom', 'absent']), reader.matchesForRom('rom'));
    assert.deepEqual(
      reader.definitionsForGames(reader.matchesForRom('rom').map((match) => match.gameId)),
      reader.definitionsForRom('rom')
    );

    assert.equal(catalogues.importDat(definition, 'nes', false), null);
    executor.execute({
      sql: "CREATE TRIGGER reject_match BEFORE INSERT ON rom_dat_matches BEGIN SELECT RAISE(ABORT, 'match rejected'); END"
    });
    assert.throws(() => catalogues.importDat(definition, 'nes', true), /match rejected/);
    assert.equal(reader.matchesForRom('rom').length, 1);
    assert.throws(() => roms.saveInspection(reader.targetsForRom('rom')[0], inspection), /match rejected/);
    assert.equal(reader.matchesForRom('rom').length, 1);
    assert.equal(reader.contentsForRom('rom').length, 1);
    executor.execute({ sql: 'DROP TRIGGER reject_match' });
    assert.equal(catalogues.assignSystem(receipt.id, 'snes'), true);
    assert.equal(reader.matchesForRom('rom').length, 0);
    assert.equal(catalogues.listDats()[0].systemId, 'snes');
    const conflict = catalogues.importDat(definition, 'nes', false)!;
    assert.throws(() => catalogues.assignSystem(receipt.id, 'nes'), /already exists/);
    assert.equal(catalogues.removeDat(conflict.id), true);
    executor.execute({
      sql: "CREATE TRIGGER reject_match BEFORE INSERT ON rom_dat_matches BEGIN SELECT RAISE(ABORT, 'match rejected'); END"
    });
    assert.throws(() => catalogues.assignSystem(receipt.id, 'nes'), /match rejected/);
    assert.equal(catalogues.listDats()[0].systemId, 'snes');
    assert.equal(reader.matchesForRom('rom').length, 0);
    executor.execute({ sql: 'DROP TRIGGER reject_match' });
    assert.equal(catalogues.assignSystem(receipt.id, 'nes'), true);
    assert.equal(catalogues.assignSystem(receipt.id, 'nes'), true);
    assert.equal(reader.matchesForRom('rom').length, 1);
    assert.equal(catalogues.removeDat(receipt.id), true);
    assert.equal(reader.matchesForRom('rom').length, 0);
  } finally {
    handle.close();
  }
});

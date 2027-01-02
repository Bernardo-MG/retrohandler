import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { metadataFromDatGame } from '../../src/domain/services/dat-metadata';
import { openLibraryDatabase } from '../../src/main/database';
import { SqliteIdentificationReader } from '../../src/main/database/repositories/identification-reader';
import { RomValidationQueries } from '../../src/main/identification/rom/rom-validation-queries';
import { SqliteDatCatalogueRepository } from '../../src/main/database/repositories/dat-catalogue';
import { SqliteRomValidationRepository } from '../../src/main/database/repositories/rom-validation';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

test('DAT changes invalidate validation records atomically', () =>
  withTestDirectory('dat-validation-', (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const executor = database.executor;
      executor.execute('rom.insertRom', 'rom', 'nes', 'Release', root);
      const dats = new SqliteDatCatalogueRepository(executor);
      const validations = new SqliteRomValidationRepository(executor);
      const definition = {
        name: 'Catalogue',
        games: [
          {
            name: 'Release',
            parent: null,
            entries: [
              { filename: 'a.nes', fingerprints: [{ algorithm: 'sha1' as const, hash: 'a'.repeat(40) }] }
            ]
          }
        ]
      };
      const dat = dats.importDat(definition, 'nes');
      const original = validations.replace('rom', dat.id, []);
      assert.throws(() => dats.importDat(definition, 'nes'), /already exists/);
      assert.deepEqual(dats.listDats().map((item) => ({ ...item })), [dat]);
      assert.deepEqual(validations.findForRom('rom'), original);
      executor.execute({
        sql: "CREATE TRIGGER reject_game BEFORE INSERT ON dat_games BEGIN SELECT RAISE(ABORT, 'rejected'); END"
      });
      assert.throws(() => dats.importDat({ ...definition, name: 'New' }, 'nes'), /rejected/);
      assert.deepEqual(dats.listDats().map((item) => ({ ...item })), [dat]);
      assert.deepEqual(validations.findForRom('rom'), original);
      executor.execute({ sql: 'DROP TRIGGER reject_game' });
      assert.equal(dats.assignSystem(dat.id, 'snes'), true);
      assert.deepEqual(validations.findForRom('rom'), []);
      assert.throws(() => validations.replace('rom', dat.id, []));
    } finally {
      database.close();
    }
  }));

test('coverage counts distinct matched definitions within each DAT and excludes no-match records', () =>
  withTestDirectory('dat-coverage-', (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const executor = database.executor;
      const dats = new SqliteDatCatalogueRepository(executor);
      const validations = new SqliteRomValidationRepository(executor);
      const reader = new SqliteIdentificationReader(executor);
      const games = ['Alpha', 'Beta', 'Gamma'].map((name) => ({
        name,
        parent: null,
        entries: [
          { filename: `${name}.nes`, fingerprints: [{ algorithm: 'sha1' as const, hash: 'a'.repeat(40) }] }
        ]
      }));
      const first = dats.importDat({ name: 'First', games }, 'nes');
      const second = dats.importDat({ name: 'Second', games }, 'nes');
      const [alpha, beta] = reader.definitionsForCatalogue(first.id, '');
      const [other] = reader.definitionsForCatalogue(second.id, '');
      for (const id of ['one', 'two', 'three']) {
        executor.execute('rom.insertRom', id, 'nes', id, root);
      }
      const query = { datId: first.id, search: '', offset: 0, limit: 1 };
      const page = reader.queryDatGames(query);
      const definition = reader.getDatGame(alpha.id);
      assert.deepEqual(definition, alpha);
      validations.replace('one', first.id, [alpha.id, beta.id]);
      validations.replace('two', first.id, [alpha.id]);
      validations.replace('three', first.id, []);
      validations.replace('three', second.id, [other.id]);
      assert.deepEqual(reader.getDatCoverage(first.id), { verified: 2, unmatched: 1 });
      assert.deepEqual(reader.getDatCoverage(second.id), { verified: 1, unmatched: 2 });
      assert.deepEqual(reader.getDatCoverage(999999), { verified: 0, unmatched: 0 });
      assert.deepEqual(reader.queryDatGames(query), page);
      assert.equal(page.total, 3);
      assert.deepEqual(
        page.items.map((item) => ({ ...item })),
        [{ id: alpha.id, name: 'Alpha', parentId: null }]
      );
      assert.equal(reader.queryDatGames({ ...query, offset: 1 }).items[0].name, 'Beta');
      const filtered = reader.queryDatGames({ ...query, search: ' gamma ' });
      assert.equal(filtered.total, 1);
      assert.equal(filtered.items[0].name, 'Gamma');
      assert.deepEqual(reader.getDatGame(alpha.id), definition);
      assert.equal(reader.getDatGame(999999), null);
      assert.deepEqual(
        reader.namesForGames([alpha.id, other.id]).map((row) => ({ ...row })),
        [
          { id: alpha.id, name: 'Alpha' },
          { id: other.id, name: 'Alpha' }
        ]
      );
      assert.deepEqual(reader.namesForGames([]), []);
      const summary = new RomValidationQueries(reader, validations).summary('one', true);
      assert.equal(summary.status, 'ambiguous');
      assert.deepEqual(
        summary.records.map(({ datGameName }) => datGameName),
        ['Alpha', 'Beta']
      );
    } finally {
      database.close();
    }
  }));

test('renaming a DAT preserves its definitions, metadata extraction and validation records', () =>
  withTestDirectory('dat-rename-', (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const executor = database.executor;
      const dats = new SqliteDatCatalogueRepository(executor);
      const reader = new SqliteIdentificationReader(executor);
      const validations = new SqliteRomValidationRepository(executor);
      const games = [
        {
          name: 'Release (1990) (Subtitle)',
          parent: null,
          entries: [
            { filename: 'game.nes', fingerprints: [{ algorithm: 'sha1' as const, hash: 'a'.repeat(40) }] }
          ]
        }
      ];
      const dat = dats.importDat({ name: 'Original', games }, 'nes');
      dats.importDat({ name: 'Other', games }, 'nes');
      dats.importDat({ name: 'TOSEC - Games', games }, 'snes');
      executor.execute('rom.insertRom', 'rom', 'nes', 'Release', root);
      const [game] = reader.definitionsForCatalogue(dat.id, '');
      const records = validations.replace('rom', dat.id, [game.id]);
      const references = { genres: [], regions: [], languages: [] };
      const metadata = metadataFromDatGame(game, references);
      assert.deepEqual(metadata, { title: game.name });
      assert.throws(() => dats.renameDat(dat.id, 'Other'), /already exists/);
      assert.throws(() => dats.renameDat(dat.id, '  '), /Invalid DAT catalogue name/);
      assert.equal(dats.renameDat(999999, 'Unknown'), false);
      assert.equal(dats.renameDat(dat.id, ' TOSEC - Games '), true);
      assert.equal(dats.renameDat(dat.id, 'TOSEC - Games'), true);
      assert.deepEqual(
        { ...dats.listDats().find((item) => item.id === dat.id) },
        { ...dat, name: 'TOSEC - Games' }
      );
      const [renamedGame] = reader.definitionsForCatalogue(dat.id, '');
      assert.deepEqual(renamedGame, game);
      assert.deepEqual(metadataFromDatGame(renamedGame, references), metadata);
      assert.deepEqual(validations.findForRom('rom'), records);
      assert.deepEqual(reader.getDatCoverage(dat.id), { verified: 1, unmatched: 0 });
    } finally {
      database.close();
    }
  }));

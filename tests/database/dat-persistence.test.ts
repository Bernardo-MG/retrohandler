import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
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
      const dat = dats.importDat(definition, 'nes', false)!;
      const original = validations.replace('rom', dat.id, []);
      assert.equal(dats.importDat(definition, 'nes', false), null);
      assert.deepEqual(validations.findForRom('rom'), original);
      executor.execute({
        sql: "CREATE TRIGGER reject_game BEFORE INSERT ON dat_games BEGIN SELECT RAISE(ABORT, 'rejected'); END"
      });
      assert.throws(() => dats.importDat(definition, 'nes', true), /rejected/);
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
      const first = dats.importDat({ name: 'First', games }, 'nes', false)!;
      const second = dats.importDat({ name: 'Second', games }, 'nes', false)!;
      const [alpha, beta] = reader.definitionsForCatalogue(first.id, '');
      const [other] = reader.definitionsForCatalogue(second.id, '');
      for (const id of ['one', 'two', 'three']) {
        executor.execute('rom.insertRom', id, 'nes', id, root);
      }
      validations.replace('one', first.id, [alpha.id, beta.id]);
      validations.replace('two', first.id, [alpha.id]);
      validations.replace('three', first.id, []);
      validations.replace('three', second.id, [other.id]);
      assert.deepEqual(reader.getDatCoverage(first.id), { verified: 2, unmatched: 1 });
      assert.deepEqual(reader.getDatCoverage(second.id), { verified: 1, unmatched: 2 });
      assert.deepEqual(reader.getDatCoverage(999999), { verified: 0, unmatched: 0 });
      const query = { datId: first.id, search: '', offset: 0, limit: 1 };
      const verified = reader.queryDatGames({ ...query, coverage: 'verified' });
      assert.equal(verified.total, 2);
      assert.equal(verified.items[0].name, 'Alpha');
      assert.equal(verified.items[0].recordedCoverage, 'verified');
      assert.equal(reader.queryDatGames({ ...query, coverage: 'verified', offset: 1 }).items[0].name, 'Beta');
      const unmatched = reader.queryDatGames({ ...query, coverage: 'unmatched' });
      assert.equal(unmatched.total, 1);
      assert.equal(unmatched.items[0].name, 'Gamma');
      assert.equal(unmatched.items[0].recordedCoverage, 'unmatched');
      assert.equal(reader.queryDatGames({ ...query, search: 'Gamma', coverage: 'verified' }).total, 0);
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

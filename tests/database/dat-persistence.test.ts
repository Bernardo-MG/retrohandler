import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { openLibraryDatabase } from '../../src/main/database';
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

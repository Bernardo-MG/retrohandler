import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { openLibraryDatabase } from '../../src/main/database';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { SqliteDatCatalogueRepository } from '../../src/main/database/repositories/dat-catalogue';
import { SqliteIdentificationReader } from '../../src/main/database/repositories/identification-reader';
import { SqliteRomValidationRepository } from '../../src/main/database/repositories/rom-validation';
import { CartridgeValidationService } from '../../src/main/identification/rom/cartridge-validation-service';
import { IdentificationService, RomContentInspector } from '../../src/main/identification';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { RomScanner } from '../../src/main/scanning';
import { RomScanService } from '../../src/main/scanning/rom-scan-service';
import { createDefaultSystemCatalogue } from '../../src/main/systems/default-system-catalogue';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

test('explicit cartridge validation records matches and DAT replacement invalidates them', () =>
  withTestDirectory('validation-', async (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const roms = new SqliteRomRepository(database.executor);
      const dats = new SqliteDatCatalogueRepository(database.executor);
      const reader = new SqliteIdentificationReader(database.executor);
      const validations = new SqliteRomValidationRepository(database.executor);
      const identification = new IdentificationService(reader, dats, validations);
      const scan = new RomScanService(roms, new RomScanner());
      const validation = new CartridgeValidationService(
        reader,
        new RomContentInspector(new ZipArchiveReader({ maxArchiveBytes: 1024, maxEntryBytes: 1024 })),
        validations,
        roms,
        dats,
        createDefaultSystemCatalogue
      );
      await writeFile(path.join(root, 'game.nes'), 'rom');
      const [release] = (await scan.scanFolder(root, 'nes')).roms;
      const definition = {
        name: 'Catalogue',
        games: [{ name: 'Game', parent: null, entries: [{ filename: 'game.nes', fingerprints: [{ algorithm: 'sha1' as const, hash: createHash('sha1').update('rom').digest('hex') }] }] }]
      };
      const dat = dats.importDat(definition, 'nes', false)!;
      assert.equal((await identification.evaluateRom(release.id)).status, 'pending');
      const [match] = await validation.validate(release.id, dat.id);
      assert.notEqual(match.datGameId, null);
      assert.equal((await identification.evaluateRom(release.id)).status, 'verified');
      assert.equal(identification.getDatCoverage(dat.id).complete, 1);
      await writeFile(path.join(root, 'game.nes'), 'changed');
      assert.equal((await identification.evaluateRom(release.id)).status, 'verified');
      const [miss] = await validation.validate(release.id, dat.id);
      assert.equal(miss.datGameId, null);
      assert.equal((await identification.evaluateRom(release.id)).status, 'unknown');
      dats.importDat(definition, 'nes', true);
      assert.deepEqual(validations.findForRom(release.id), []);
    } finally {
      database.close();
    }
  }));

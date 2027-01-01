import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { openLibraryDatabase } from '../../src/main/database';
import type { DatCatalogueDefinition } from '../../src/domain/model/dat-catalogue';
import { SqliteRomMetadataRepository } from '../../src/main/database/repositories/rom-metadata';
import { SqliteReferenceCatalogueReader } from '../../src/main/database/repositories/reference-catalogues';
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
      const repository = new SqliteRomMetadataRepository(database.executor);
      const references = new SqliteReferenceCatalogueReader(database.executor);
      const validation = new CartridgeValidationService(
        reader,
        new RomContentInspector(new ZipArchiveReader({ maxArchiveBytes: 1024, maxEntryBytes: 1024 })),
        validations,
        roms,
        dats,
        createDefaultSystemCatalogue,
        repository,
        references,
        (operation) => database.executor.transaction(operation)
      );
      await writeFile(path.join(root, 'game.nes'), 'rom');
      const [release] = (await scan.scanFolder(root, 'nes')).roms;
      const definition: DatCatalogueDefinition = {
        name: 'Catalogue',
        games: [
          {
            name: 'Game',
            parent: null,
            entries: [
              {
                filename: 'game.nes',
                fingerprints: [
                  { algorithm: 'sha1' as const, hash: createHash('sha1').update('rom').digest('hex') }
                ]
              }
            ]
          }
        ]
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

test('verified DAT metadata fills only missing fields and ambiguous matches never select conflicting values', () =>
  withTestDirectory('dat-metadata-', async (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const roms = new SqliteRomRepository(database.executor);
      const dats = new SqliteDatCatalogueRepository(database.executor);
      const reader = new SqliteIdentificationReader(database.executor);
      const validations = new SqliteRomValidationRepository(database.executor);
      const references = new SqliteReferenceCatalogueReader(database.executor);
      const metadata = new SqliteRomMetadataRepository(database.executor);
      const validation = new CartridgeValidationService(
        reader,
        new RomContentInspector(new ZipArchiveReader({ maxArchiveBytes: 1024, maxEntryBytes: 1024 })),
        validations,
        roms,
        dats,
        createDefaultSystemCatalogue,
        metadata,
        references,
        (operation) => database.executor.transaction(operation)
      );
      await writeFile(path.join(root, 'first.nes'), 'rom');
      await writeFile(path.join(root, 'second.nes'), 'different');
      const { roms: releases } = await new RomScanService(roms, new RomScanner()).scanFolder(root, 'nes');
      const first = releases.find(({ title }) => title === 'first')!;
      const second = releases.find(({ title }) => title === 'second')!;
      metadata.update(first.id, {
        title: 'My title',
        version: 'Custom version',
        publishers: ['My publisher']
      });
      const fingerprints = [
        { algorithm: 'sha1' as const, hash: createHash('sha1').update('rom').digest('hex') }
      ];
      const definition: DatCatalogueDefinition = {
        name: 'DAT',
        games: [
          {
            name: 'Game (USA) (Fr,En) (Rev 1)',
            parent: null,
            metadata: { region: 'Japan', publisher: 'DAT publisher', year: '1990', developer: 'Studio' },
            entries: [{ filename: 'first.nes', fingerprints }]
          },
          {
            name: 'Game (Europe) (En,Fr) (Rev 2)',
            parent: null,
            metadata: { publisher: 'DAT publisher', year: '1991', developer: 'Studio' },
            entries: [{ filename: 'first.nes', fingerprints }]
          }
        ]
      };
      const dat = dats.importDat(definition, 'nes', false)!;
      assert.deepEqual(
        reader.definitionsForCatalogue(dat.id, '').map(({ metadata }) => metadata),
        [definition.games[0].metadata, definition.games[1].metadata]
      );
      // If metadata cannot be saved, the validation operation must not leave new records behind.
      database.executor.execute({
        sql: "CREATE TRIGGER reject_language BEFORE INSERT ON rom_languages BEGIN SELECT RAISE(ABORT, 'metadata rejected'); END"
      });
      await assert.rejects(validation.validate(first.id, dat.id), /metadata rejected/);
      assert.deepEqual(validations.findForRom(first.id), []);
      assert.deepEqual(metadata.find(first.id)!.metadata.toData().languages, []);
      database.executor.execute({ sql: 'DROP TRIGGER reject_language' });
      assert.equal((await validation.validate(first.id, dat.id)).length, 2);
      const result = metadata.find(first.id)!;
      assert.equal(result.rom.toData().title, 'My title');
      assert.equal(result.rom.toData().version, 'Custom version');
      assert.deepEqual(result.metadata.toData().publishers, ['My publisher']);
      assert.deepEqual(result.metadata.toData().languages, ['en', 'fr']);
      assert.deepEqual(result.metadata.toData().developers, ['Studio']);
      assert.deepEqual(result.metadata.toData().regions, []);
      assert.equal(result.metadata.toData().releaseDate, null);
      const [miss] = await validation.validate(second.id, dat.id);
      assert.equal(miss.datGameId, null);
      assert.deepEqual(metadata.find(second.id)!.metadata.toData().languages, []);
      // A replacement DAT invalidates the old records. A new exact match can fill missing fields.
      dats.importDat({ ...definition, games: [definition.games[0]] }, 'nes', true);
      await validation.validate(first.id, dat.id);
      const enriched = metadata.find(first.id)!.metadata.toData();
      assert.deepEqual(enriched.regions, ['JP']);
      assert.equal(enriched.releaseDate, '1990');
      assert.deepEqual(enriched.publishers, ['My publisher']);
      // A later conflicting match must not overwrite previously saved fields.
      const other = dats.importDat(
        { name: 'Another DAT', games: [{ ...definition.games[1], metadata: { year: '2000' } }] },
        'nes',
        false
      )!;
      await validation.validate(first.id, other.id);
      assert.deepEqual(metadata.find(first.id)!.metadata.toData(), enriched);
    } finally {
      database.close();
    }
  }));

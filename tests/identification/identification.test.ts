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
import {
  DatCatalogueService,
  RomValidationQueries,
  RomContentInspector
} from '../../src/main/identification';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { RomScanner } from '../../src/main/scanning';
import { RomScanService } from '../../src/main/scanning/rom-scan-service';
import { createDefaultSystemCatalogue } from '../../src/main/systems/default-system-catalogue';
import { SystemCatalogue } from '../../src/main/systems/system-catalogue';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';
import { createArchiveFixture } from '../helpers/archive-fixtures';

test('explicit cartridge validation records matches and DAT removal invalidates them', () =>
  withTestDirectory('validation-', async (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const roms = new SqliteRomRepository(database.executor);
      const dats = new SqliteDatCatalogueRepository(database.executor);
      const reader = new SqliteIdentificationReader(database.executor);
      const validations = new SqliteRomValidationRepository(database.executor);
      const catalogue = new DatCatalogueService(reader, dats);
      const validationQueries = new RomValidationQueries(reader, validations);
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
      const dat = dats.importDat(definition, 'nes');
      assert.equal(validationQueries.summary(release.id, true).status, 'not-validated');
      const [match] = await validation.validate(release.id, dat.id);
      assert.notEqual(match.datGameId, null);
      assert.equal(validationQueries.summary(release.id, true).status, 'verified');
      assert.deepEqual(catalogue.getDatCoverage(dat.id), { verified: 1, unmatched: 0 });
      const page = catalogue.queryDatGames({
        datId: dat.id,
        search: ' GAME ',
        coverage: 'verified',
        offset: 0,
        limit: 1
      });
      assert.equal(page.total, 1);
      assert.equal(page.items[0].recordedCoverage, 'verified');
      assert.equal(catalogue.getDatGame(page.items[0].id)!.matchingRoms[0].id, release.id);
      assert.deepEqual(
        catalogue.queryDatGames({ datId: dat.id, search: '', coverage: 'unmatched', offset: 0, limit: 1 }),
        { items: [], total: 0 }
      );
      assert.deepEqual(catalogue.queryDatGames({ datId: dat.id, search: '', offset: 1, limit: 1 }), {
        items: [],
        total: 1
      });
      await writeFile(path.join(root, 'game.nes'), 'changed');
      assert.equal(validationQueries.summary(release.id, true).status, 'verified');
      const [miss] = await validation.validate(release.id, dat.id);
      assert.equal(miss.datGameId, null);
      assert.equal(validationQueries.summary(release.id, true).status, 'no-match');
      assert.deepEqual(catalogue.getDatCoverage(dat.id), { verified: 0, unmatched: 1 });
      assert.equal(catalogue.getDatGame(page.items[0].id)!.recordedCoverage, 'unmatched');
      assert.equal(dats.removeDat(dat.id), true);
      assert.deepEqual(validations.findForRom(release.id), []);
    } finally {
      database.close();
    }
  }));

test('explicit matching accepts manually selected entry points independently of scan preferences', () =>
  withTestDirectory('manual-entry-validation-', async (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    try {
      const roms = new SqliteRomRepository(database.executor);
      const dats = new SqliteDatCatalogueRepository(database.executor);
      const validations = new SqliteRomValidationRepository(database.executor);
      const definition = { id: 'nes', name: 'NES', manufacturer: null, extensions: ['.nes'] };
      let systems = new SystemCatalogue({ systems: [{ ...definition, autoSelectEntryPoint: false }] });
      const catalogue = () => systems;
      const validation = new CartridgeValidationService(
        new SqliteIdentificationReader(database.executor),
        new RomContentInspector(new ZipArchiveReader({ maxArchiveBytes: 1024, maxEntryBytes: 1024 })),
        validations,
        roms,
        dats,
        catalogue,
        new SqliteRomMetadataRepository(database.executor),
        new SqliteReferenceCatalogueReader(database.executor),
        (operation) => database.executor.transaction(operation)
      );
      await writeFile(path.join(root, 'game.nes'), 'rom');
      const [release] = (await new RomScanService(roms, new RomScanner(catalogue)).scanFolder(root, 'nes'))
        .roms;
      const dat = dats.importDat(
        {
          name: 'Catalogue',
          games: [
            {
              name: 'Game',
              parent: null,
              entries: [
                {
                  filename: 'game.nes',
                  fingerprints: [{ algorithm: 'sha1', hash: createHash('sha1').update('rom').digest('hex') }]
                }
              ]
            }
          ]
        },
        'nes'
      );
      assert.deepEqual(roms.entryPointsForRom(release.id), []);
      assert.equal(validation.isEligible(release.id), false);
      assert.equal((await validation.validateCatalogue(dat.id)).skipped, 1);
      assert.deepEqual(validations.findForRom(release.id), []);
      roms.updateLaunchPaths(release.id, [{ relativePath: 'game.nes', label: null }], []);
      assert.deepEqual(validations.findForRom(release.id), []);

      // Both an explicitly disabled and an omitted scan preference permit manual matching.
      for (const system of [systems, new SystemCatalogue({ systems: [definition] })]) {
        systems = system;
        assert.equal(validation.isEligible(release.id), true);
        assert.notEqual((await validation.validate(release.id, dat.id))[0].datGameId, null);
        const result = await validation.validateCatalogue(dat.id);
        assert.deepEqual(result, {
          verified: 1,
          ambiguous: 0,
          noMatch: 0,
          skipped: 0,
          errors: 0,
          firstError: null,
          cancelled: false
        });
      }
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
      const dat = dats.importDat(definition, 'nes');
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
      const queries = new RomValidationQueries(reader, validations);
      assert.equal(queries.summary(first.id, true).status, 'ambiguous');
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
      // Removing an ambiguous catalogue permits a new exact match to fill missing fields.
      assert.equal(dats.removeDat(dat.id), true);
      const exact = dats.importDat({ ...definition, games: [definition.games[0]] }, 'nes');
      await validation.validate(first.id, exact.id);
      const enriched = metadata.find(first.id)!.metadata.toData();
      assert.deepEqual(enriched.regions, ['JP']);
      assert.equal(enriched.releaseDate, '1990');
      assert.deepEqual(enriched.publishers, ['My publisher']);
      // A later conflicting match must not overwrite previously saved fields.
      const other = dats.importDat(
        { name: 'Another DAT', games: [{ ...definition.games[1], metadata: { year: '2000' } }] },
        'nes'
      );
      await validation.validate(first.id, other.id);
      assert.equal(queries.summary(first.id, true).status, 'verified');
      assert.deepEqual(metadata.find(first.id)!.metadata.toData(), enriched);
    } finally {
      database.close();
    }
  }));

test('compressed cartridges are inspected without accepting disc evidence', () =>
  withTestDirectory('cartridge-content-', async (root) => {
    const inspector = new RomContentInspector(
      new ZipArchiveReader({ maxArchiveBytes: 4096, maxEntryBytes: 1024 })
    );
    const filename = path.join(root, 'game.zip');
    await writeFile(filename, createArchiveFixture('rom', 'game.nes'));
    const result = await inspector.inspectNew({ path: root, relativePath: 'game.zip' });
    assert.equal(result.status, 'inspected');
    assert.equal(result.contents[0].entryPath, 'game.nes');
    assert.ok(
      result.contents[0].fingerprints.some(
        ({ algorithm, hash }) =>
          algorithm === 'sha1' && hash === createHash('sha1').update('rom').digest('hex')
      )
    );
    for (const extension of ['chd', 'fds']) {
      await writeFile(filename, createArchiveFixture('rom', `game.${extension}`));
      assert.equal(
        (await inspector.inspectNew({ path: root, relativePath: 'game.zip' })).status,
        'unsupported'
      );
      await writeFile(path.join(root, `game.${extension}`), 'rom');
      assert.equal(
        (await inspector.inspectNew({ path: root, relativePath: `game.${extension}` })).status,
        'unsupported'
      );
    }
  }));

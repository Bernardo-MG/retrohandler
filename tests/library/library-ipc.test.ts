import { ExportWorkflowService } from '../../src/main/export/export-workflow-service';
import { GameGroupService } from '../../src/main/library/game-group-service';
import { LibraryMetadataEditor } from '../../src/main/metadata/rom-metadata-editor';
import { SqliteReferenceCatalogueReader } from '../../src/main/database/repositories/reference-catalogues';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMainInvokeEvent } from 'electron';
import type { LibraryBrowseQuery } from '../../src/contracts/library/library-browse';
import type { Identification } from '../../src/contracts/identification';
import type { RomExportEntry } from '../../src/main/plugins/capabilities';
import { parseRomId, parseRomIds } from '../../src/main/library/library-validation';
import { channels } from '../../src/contracts/ipc-channels';
import {
  openLibraryDatabase,
  SqliteRomArtworkRepository,
  SqliteLibraryExportRepository,
  SqliteDatCatalogueRepository,
  SqliteLibraryRepository,
  SqliteGameRepository,
  SqliteRomMetadataRepository,
  SqliteRomRepository
} from '../../src/main/database';
import { Registry } from '../../src/main/components/registry';
import type {
  ArtworkProvider,
  MetadataCatalogueManager,
  MetadataProvider
} from '../../src/main/plugins/capabilities';
import { ExportInputPreparer, ExportService } from '../../src/main/export';
import { IpcLifecycle } from '../../src/main/ipc/ipc-lifecycle';
import { registerLibraryIpc } from '../../src/main/library/library-ipc';
import { registerIdentificationIpc } from '../../src/main/identification/identification-ipc';
import { registerRomMetadataIpc } from '../../src/main/metadata/rom-metadata-ipc';
import { registerMetadataProviderIpc } from '../../src/main/metadata/metadata-ipc';
import { registerExportIpc } from '../../src/main/export/export-ipc';
import { RomArtworkService } from '../../src/main/metadata/rom-artwork-service';
import { LibraryService } from '../../src/main/library/library-service';
import { RomMetadataEnrichment } from '../../src/main/metadata/rom-metadata-enrichment';
import { RomMetadataService } from '../../src/main/metadata/rom-metadata-service';
import { RomScanService } from '../../src/main/scanning/rom-scan-service';
import { LibraryOperations } from '../../src/main/library/library-operations';
import { createDesktopApi } from '../../src/preload/desktop-api';
import type { IpcTransport } from '../../src/preload/ipc/ipc-client';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';
import { createTestImageCache } from '../helpers/image-cache';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);
const query: LibraryBrowseQuery = {
  search: '',
  systemId: null,
  sort: 'title',
  descending: false,
  limit: 20,
  offset: 0
};
const pending: Identification = { status: 'pending', comparisons: [], completeness: null };

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

class Transport extends EventEmitter implements IpcTransport {
  constructor(
    public readonly id: number,
    private readonly handlers: ReadonlyMap<string, Handler>
  ) {
    super();
  }

  public isDestroyed(): boolean {
    return false;
  }

  public send(channel: string, ...args: unknown[]): void {
    this.emit(channel, { sender: 'private' }, ...args);
  }

  public async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = this.handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return handler({ sender: this } as unknown as IpcMainInvokeEvent, ...args);
  }
}

function waitForCancellation(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }));
    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

async function withLibrary<T>(
  run: (fixture: Awaited<ReturnType<typeof libraryFixture>>) => Promise<T>
): Promise<T> {
  return withTestDirectory('library-ipc-', async (root) => {
    const database = openLibraryDatabase(path.join(root, 'library.sqlite'), sqliteTestAdapter);
    const handlers = new Map<string, Handler>();
    const lifecycle = new IpcLifecycle<IpcMainInvokeEvent>(
      {
        handle: (channel, handler) => {
          assert.equal(handlers.has(channel), false, `Duplicate channel: ${channel}`);
          handlers.set(channel, handler);
        },
        removeHandler: (channel) => void handlers.delete(channel)
      },
      () => true
    );
    try {
      return await run(await libraryFixture(root, database, lifecycle, handlers));
    } finally {
      await lifecycle.stop();
      database.close();
    }
  });
}

async function libraryFixture(
  root: string,
  database: ReturnType<typeof openLibraryDatabase>,
  lifecycle: IpcLifecycle<IpcMainInvokeEvent>,
  handlers: ReadonlyMap<string, Handler>
) {
  const romDirectory = path.join(root, 'roms');
  const destination = path.join(root, 'export');
  await mkdir(romDirectory);
  const filename = path.join(romDirectory, 'Game.nes');
  await writeFile(filename, 'rom');
  const roms = new SqliteRomRepository(database.executor);
  const reader = new SqliteLibraryRepository(database.executor);
  const games = new SqliteGameRepository(database.executor);
  const metadata = createMetadataEditor(database.executor);
  const artworkReferences = new SqliteRomArtworkRepository(database.executor);
  const dats = new SqliteDatCatalogueRepository(database.executor);
  const cache = createTestImageCache(path.join(root, 'artwork'));
  const imageId = await cache.store(PNG);
  const artwork = new RomArtworkService(artworkReferences, cache);
  const operations = new LibraryOperations();
  const metadataProviders = new Registry<MetadataProvider>();
  metadataProviders.register({
    id: 'example',
    name: 'Example',
    search: ({ query: title }) => [{ id: '1', title, released: '', slug: null }],
    getMetadata: () => ({
      title: 'Imported',
      description: 'Imported description',
      released: '2000',
      developer: '',
      publisher: '',
      genre: '',
      providerSlug: null,
      genres: ['action']
    })
  });
  const artworkProviders = new Registry<ArtworkProvider>();
  artworkProviders.register({
    id: 'images',
    name: 'Images',
    artworkTypes: ['boxart', 'logo'],
    getCover: async () => imageId,
    search: async ({ query: title }) => [{ title, artworkId: imageId }]
  });
  const library = new LibraryService(reader, { evaluateRoms: async (ids) => ids.map(() => pending) }, roms);
  const scanner = new RomScanService(roms, {
    scan: async (folder, systemId, options) => {
      options?.onProgress?.({
        filesVisited: 1,
        directoriesVisited: 1,
        romsFound: 1,
        ignored: 0,
        warnings: 0,
        currentPath: filename
      });
      return {
        root: folder,
        systemId,
        ignored: 0,
        warnings: [],
        roms: [{ systemId, title: 'Game', path: folder, entryName: 'Game.nes', files: [filename] }]
      };
    }
  });
  registerLibraryIpc(
    { library, scanner, groups: new GameGroupService(games, reader) },
    lifecycle,
    { showOpenDialog: async () => ({ canceled: false, filePaths: [romDirectory] }) },
    operations,
    lifecycle.signal
  );
  registerMetadataProviderIpc(metadataProviders, lifecycle);
  registerRomMetadataIpc(
    {
      metadata,
      metadataService: new RomMetadataService(metadata),
      artwork,
      enrichment: new RomMetadataEnrichment(metadata, artwork),
      metadataProviders,
      artworkProviders,
      catalogues: new Registry<MetadataCatalogueManager>()
    },
    lifecycle,
    operations,
    lifecycle.signal
  );
  let inspectionStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    inspectionStarted = resolve;
  });
  const definition = {
    name: 'Catalogue',
    games: [
      {
        name: 'Game',
        parent: null,
        entries: [{ filename: 'Game.nes', fingerprints: [{ algorithm: 'crc32' as const, hash: '01234567' }] }]
      }
    ]
  };
  registerIdentificationIpc(
    {
      listDats: () => dats.listDats(),
      queryDatGames: () => ({ items: [], total: 0 }),
      getDatCoverage: () => ({ complete: 0, partial: 0, missing: 0, unknown: 0 }),
      getDatGame: () => null,
      assignDatSystem: (id, systemId) => dats.assignSystem(id, systemId),
      removeDat: (id) => dats.removeDat(id),
      importDat: async (_filename, systemId, replace) => dats.importDat(definition, systemId, replace),
      evaluateRom: async () => pending,
      compareRom: async () => ({
        gameId: 1,
        datId: 1,
        datName: 'Catalogue',
        name: 'Game',
        confidence: 'unknown',
        completeness: { status: 'missing', expected: 1, matched: 0, missing: 1, extra: 0, exact: false }
      }),
      inspectRom: async (_id, options) => {
        assert.ok(options?.signal);
        options.onProgress?.({ fileId: 1, status: 'cached' }, 1, 1);
        inspectionStarted?.();
        return waitForCancellation(options.signal);
      },
      inspectSystem: async () => []
    },
    lifecycle,
    {
      showOpenDialog: async () => ({ canceled: false, filePaths: [path.join(root, 'catalogue.dat')] })
    },
    operations,
    lifecycle.signal,
    (id) => id === 'nes'
  );
  const exportLibrary = new SqliteLibraryExportRepository(database.executor);
  const exporters = new Registry<ExportService>();
  let exported: readonly RomExportEntry[] = [];
  const exporter = {
    id: 'example',
    name: 'Example',
    export: async ({ entries }: { entries: readonly RomExportEntry[] }) => {
      exported = entries;
      return { copied: 0 };
    }
  };
  exporters.register(
    new ExportService(new ExportInputPreparer(exportLibrary, exportLibrary), exporter, {
      validate: (entries) => ({
        references: new Map(entries.map((entry) => [entry.entryName, { folder: 'nes', entries: [entry] }])),
        validation: { exportableRoms: entries.length, skippedRoms: 0, warnings: [], collisions: [] }
      }),
      validateFolderExport: () => undefined
    })
  );
  registerExportIpc(
    new ExportWorkflowService(exporters),
    lifecycle,
    { showOpenDialog: async () => ({ canceled: false, filePaths: [destination] }) },
    operations
  );
  const transport = new Transport(1, handlers);
  const api = createDesktopApi(transport);
  const other = createDesktopApi(new Transport(2, handlers));
  return {
    api,
    other,
    transport,
    root,
    filename,
    romDirectory,
    destination,
    database,
    imageId,
    started,
    exported: () => exported
  };
}

test('library IPC scans, browses, groups, assigns systems, relocates and removes logical releases', () =>
  withLibrary(async ({ api, root, filename, romDirectory }) => {
    const progress: unknown[] = [];
    const unsubscribe = api.onRomScanProgress((update) => progress.push(update));
    assert.equal(await api.chooseRomFolder(), romDirectory);
    const scan = await api.scanRoms(romDirectory, 'nes', 'scan');
    assert.equal(scan.roms.length, 1);
    assert.equal(progress.length, 2);
    unsubscribe();
    const id = scan.roms[0].id;
    assert.equal((await api.getLibraryStatistics()).total.romCount, 1);
    assert.equal((await api.queryLibrary(query, 'query')).items[0].id, id);
    assert.equal((await api.getRomFiles(id))[0].availability, 'available');
    const group = await api.createGameGroup('Group', [id]);
    assert.equal((await api.renameGameGroup(group.id, 'Renamed')).title, 'Renamed');
    assert.equal((await api.queryLibrary({ ...query, gameId: group.id }, 'query2')).total, 1);
    await assert.rejects(api.assignRomSystem('snes', [id, 'missing']), /ROM not found/);
    assert.equal((await api.getRomMetadata(id))?.systemId, 'nes');
    assert.equal(await api.assignRomSystem('snes', [id, id]), 1);
    assert.equal((await api.queryLibrary({ ...query, systemId: 'snes' }, 'query3')).total, 1);
    assert.equal(await api.setGameGroup(null, [id]), 1);
    assert.deepEqual(await api.listGameGroups(), []);
    const moved = path.join(root, 'moved');
    await mkdir(moved);
    await rename(filename, path.join(moved, 'Moved.nes'));
    await assert.rejects(api.relocateRom(id, moved, '../bad'), /Invalid ROM relocation/);
    assert.equal((await api.relocateRom(id, moved, 'Moved.nes')).id, id);
    assert.equal(await api.removeRoms([id]), 1);
    assert.equal((await api.getLibraryStatistics()).total.romCount, 0);
    assert.equal(await readFile(path.join(moved, 'Moved.nes'), 'utf8'), 'rom');
  }));

test('library IPC applies selected metadata and independent artwork types, and rejects unsafe input', () =>
  withLibrary(async ({ api, transport, romDirectory, imageId }) => {
    const [rom] = (await api.scanRoms(romDirectory, 'nes', 'scan')).roms;
    const id = rom.id;
    assert.ok((await api.getReferenceCatalogues()).regions.some(({ code }) => code === 'JP'));
    const manual = await api.updateRomMetadata(id, {
      title: 'Curated',
      description: 'Keep',
      regions: ['JP']
    });
    for (const raw of [
      { provider: 'unwanted' },
      { genres: [42] },
      { title: null },
      { maxPlayers: 0 },
      { description: 'bad\0text' }
    ]) {
      await assert.rejects(transport.invoke(channels.updateRomMetadata, id, raw), /Invalid ROM metadata/);
    }
    await assert.rejects(api.updateRomMetadata(id, { genres: ['unknown'] }), /Unknown genres code/);
    assert.deepEqual(await api.getRomMetadata(id), manual);
    const [candidate] = await api.searchMetadata('example', 'Game', 'nes');
    assert.equal((await api.applyRomMetadata('example', id, candidate.id, ['genres'])).title, 'Curated');
    assert.deepEqual((await api.getRomMetadata(id))?.genres, ['action']);
    assert.deepEqual(await api.listArtworkProviders(), [
      { id: 'images', name: 'Images', artworkTypes: ['boxart', 'logo'] }
    ]);
    assert.equal(await api.findRomArtwork('images', { system: 'nes', title: 'Game', type: 'logo' }), imageId);
    assert.equal(
      (await api.searchRomArtwork('images', { system: 'nes', query: 'Game', type: 'boxart' }))[0].filename,
      imageId
    );
    await assert.rejects(api.assignRomArtwork(id, 'boxart', '../image.png'), /Invalid artwork filename/);
    assert.equal(await api.assignRomArtwork(id, 'boxart', imageId), true);
    assert.equal(await api.assignRomArtwork(id, 'logo', imageId), true);
    assert.equal(await api.removeRomArtwork(id, 'boxart'), true);
    assert.deepEqual(await api.listRomArtworks(id), [{ type: 'logo', filename: imageId }]);
    const enriched = await api.enrichRomMetadata(
      { systemId: null, artworkProviderId: 'images', artworkTypes: ['boxart'] },
      'enrich'
    );
    assert.equal(enriched.artworksAdded, 1);
    assert.equal((await api.getRomMetadata(id))?.description, 'Keep');
    await assert.rejects(
      api.enrichRomMetadata(
        { systemId: null, artworkProviderId: 'images', artworkTypes: ['fanart'] },
        'invalid'
      ),
      /does not support/
    );
  }));

test('library DAT replacement is confirmed and inspection cancellation is sender-owned', () =>
  withLibrary(async ({ api, other, romDirectory, started }) => {
    const [rom] = (await api.scanRoms(romDirectory, 'nes', 'scan')).roms;
    const filename = await api.chooseDatFile();
    assert.ok(filename);
    await assert.rejects(api.importDatCatalogue(filename, 'unknown', false), /Unknown system ID/);
    await assert.rejects(api.importDatCatalogue('relative.dat', 'nes', false), /Invalid DAT import/);
    const imported = await api.importDatCatalogue(filename, 'nes', false);
    assert.ok(imported);
    assert.equal(await api.importDatCatalogue(filename, 'nes', false), null);
    assert.equal((await api.listDatCatalogues()).length, 1);
    assert.equal((await api.importDatCatalogue(filename, 'nes', true))?.id, imported.id);
    const progress: unknown[] = [];
    const unsubscribe = api.onInspectionProgress((update) => progress.push(update));
    const inspection = api.inspectRom(rom.id, 'inspect');
    await started;
    assert.equal(progress.length, 1);
    assert.equal(await other.cancelInspection('inspect'), false);
    await assert.rejects(api.removeRoms([rom.id]), /already running/);
    const rejected = assert.rejects(inspection, { name: 'AbortError' });
    assert.equal(await api.cancelInspection('inspect'), true);
    await rejected;
    unsubscribe();
    assert.equal((await api.getRomIdentification(rom.id)).status, 'pending');
    assert.equal((await api.compareRom(rom.id, 1)).completeness.status, 'missing');
    await assert.rejects(api.assignDatSystem(imported.id, 'unknown'), /Unknown system ID/);
    assert.equal(await api.assignDatSystem(imported.id, 'nes'), true);
    assert.equal(await api.removeDatCatalogue(imported.id), true);
    assert.deepEqual(await api.listDatCatalogues(), []);
  }));

test('library export IPC receives the normalized selection and protects the registered ROM directory', () =>
  withLibrary(async ({ api, romDirectory, destination, exported }) => {
    const [rom] = (await api.scanRoms(romDirectory, 'nes', 'scan')).roms;
    await api.updateRomMetadata(rom.id, { releaseDate: '2000', genres: ['action'] });
    await assert.rejects(
      api.prepareExport('example', {
        destination: romDirectory,
        systemId: null,
        includeArtwork: false,
        overrides: {}
      }),
      /overlaps a ROM source/
    );
    const review = await api.prepareExport('example', {
      destination,
      systemId: null,
      includeArtwork: false,
      overrides: {}
    });
    assert.equal(review.exportableRoms, 1);
    assert.equal((await api.runExport(review.preparationId, {})).copied, 0);
    assert.equal(exported()[0].id, rom.id);
    assert.equal(exported()[0].metadata.releaseDate, '2000');
    assert.deepEqual(exported()[0].metadata.genreNames, ['Action']);
    assert.deepEqual(exported()[0].files, [{ relativePath: '.', filename: 'Game.nes' }]);
  }));

test('ROM identifier parsing accepts only bounded nonempty strings and deduplicates selections', () => {
  assert.equal(parseRomId('rom-1'), 'rom-1');
  assert.equal(parseRomId('x'.repeat(128)), 'x'.repeat(128));
  for (const invalid of ['', 'x'.repeat(129), 'a\0b', null, 1, { romId: 'rom-1' }]) {
    assert.throws(() => parseRomId(invalid), /Invalid ROM ID/);
    assert.throws(() => parseRomIds(['rom-1', invalid]), /Invalid ROM ID/);
  }
  assert.deepEqual(parseRomIds(['rom-1', 'rom-2', 'rom-1']), ['rom-1', 'rom-2']);
});

function createMetadataEditor(
  executor: ConstructorParameters<typeof SqliteRomMetadataRepository>[0]
): LibraryMetadataEditor {
  const references = new SqliteReferenceCatalogueReader(executor);
  const repository = new SqliteRomMetadataRepository(executor, undefined, references);
  return new LibraryMetadataEditor(repository, repository, references);
}

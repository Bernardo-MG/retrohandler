import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMainInvokeEvent } from 'electron';
import type { CollectionBrowseQuery } from '../../src/contracts/collection-library';
import type { CollectionIdentification } from '../../src/contracts/collection-identification';
import type { CollectionExportEntry } from '../../src/main/plugins/export';
import { channels } from '../../src/ipc-channels';
import {
  openCollectionDatabase,
  SqliteCollectionArtworkRepository,
  SqliteCollectionExportRepository,
  SqliteCollectionIdentificationRepository,
  SqliteCollectionLibraryRepository,
  SqliteCollectionMetadataRepository,
  SqliteCollectionRepository
} from '../../src/main/database';
import { Registry } from '../../src/main/components/registry';
import type {
  ArtworkProvider,
  MetadataCatalogueManager,
  MetadataProvider
} from '../../src/main/plugins/capabilities';
import { ExportInputPreparer, ExportService } from '../../src/main/plugins/export';
import { IpcLifecycle } from '../../src/main/ipc/ipc-lifecycle';
import { registerCollectionLibraryIpc } from '../../src/main/ipc/collection-library-ipc';
import { registerCollectionIdentificationIpc } from '../../src/main/ipc/collection-identification-ipc';
import { registerCollectionMetadataIpc } from '../../src/main/ipc/collection-metadata-ipc';
import { registerMetadataProviderIpc } from '../../src/main/ipc/metadata-ipc';
import { registerExportIpc } from '../../src/main/ipc/export-ipc';
import {
  CollectionArtworkService,
  CollectionLibraryService,
  CollectionMetadataEnrichment,
  CollectionMetadataService,
  CollectionScanService,
  LibraryOperations
} from '../../src/main/services/library';
import { createCollectionDesktopApi } from '../../src/preload/desktop-api';
import type { IpcTransport } from '../../src/preload/ipc/ipc-client';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';
import { createTestImageCache } from '../helpers/image-cache';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);
const query: CollectionBrowseQuery = {
  search: '',
  systemId: null,
  sort: 'title',
  descending: false,
  limit: 20,
  offset: 0
};
const pending: CollectionIdentification = { status: 'pending', comparisons: [], completeness: null };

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

async function withCollection<T>(
  run: (fixture: Awaited<ReturnType<typeof collectionFixture>>) => Promise<T>
): Promise<T> {
  return withTestDirectory('collection-ipc-', async (root) => {
    const database = openCollectionDatabase(path.join(root, 'collection.sqlite'), sqliteTestAdapter);
    const handlers = new Map<string, Handler>();
    const lifecycle = new IpcLifecycle<IpcMainInvokeEvent>({
      handle: (channel, handler) => {
        assert.equal(handlers.has(channel), false, `Duplicate channel: ${channel}`);
        handlers.set(channel, handler);
      }
    });
    try {
      return await run(await collectionFixture(root, database, lifecycle, handlers));
    } finally {
      await lifecycle.stop();
      database.close();
    }
  });
}

async function collectionFixture(
  root: string,
  database: ReturnType<typeof openCollectionDatabase>,
  lifecycle: IpcLifecycle<IpcMainInvokeEvent>,
  handlers: ReadonlyMap<string, Handler>
) {
  const romDirectory = path.join(root, 'roms');
  const destination = path.join(root, 'export');
  await mkdir(romDirectory);
  const filename = path.join(romDirectory, 'Game.nes');
  await writeFile(filename, 'rom');
  const roms = new SqliteCollectionRepository(database.executor);
  const groups = new SqliteCollectionLibraryRepository(database.executor);
  const metadata = new SqliteCollectionMetadataRepository(database.executor);
  const artworkReferences = new SqliteCollectionArtworkRepository(database.executor);
  const dats = new SqliteCollectionIdentificationRepository(database.executor);
  const cache = createTestImageCache(path.join(root, 'artwork'));
  const imageId = await cache.store(PNG);
  const artwork = new CollectionArtworkService(artworkReferences, cache);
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
  const library = new CollectionLibraryService(groups, { evaluateRom: async () => pending });
  const scanner = new CollectionScanService(roms, {
    scan: async (folder, systemId, options) => {
      options?.onProgress?.({
        filesVisited: 1,
        directoriesVisited: 1,
        gamesFound: 1,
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
  registerCollectionLibraryIpc(
    { library, scanner, roms, groups },
    lifecycle,
    { showOpenDialog: async () => ({ canceled: false, filePaths: [romDirectory] }) },
    operations,
    lifecycle.signal
  );
  registerMetadataProviderIpc(metadataProviders, lifecycle);
  registerCollectionMetadataIpc(
    {
      metadata,
      metadataService: new CollectionMetadataService(metadata),
      artwork,
      enrichment: new CollectionMetadataEnrichment(metadata, artwork),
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
  let replace = false;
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
  registerCollectionIdentificationIpc(
    {
      listDats: () => dats.listDats(),
      removeDat: (id) => dats.removeDat(id),
      importDat: async (_filename, confirm) =>
        dats.importDat(definition, false) ??
        ((await confirm(definition.name)) ? dats.importDat(definition, true) : null),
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
      showOpenDialog: async () => ({ canceled: false, filePaths: [path.join(root, 'catalogue.dat')] }),
      showMessageBox: async () => ({ response: replace ? 1 : 0, checkboxChecked: false })
    },
    operations,
    lifecycle.signal
  );
  const exportLibrary = new SqliteCollectionExportRepository(database.executor);
  const exporters = new Registry<ExportService>();
  let exported: readonly CollectionExportEntry[] = [];
  const exporter = {
    id: 'example',
    name: 'Example',
    export: async ({ entries }: { entries: readonly CollectionExportEntry[] }) => {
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
    exporters,
    lifecycle,
    { showOpenDialog: async () => ({ canceled: false, filePaths: [destination] }) },
    operations
  );
  const transport = new Transport(1, handlers);
  const api = createCollectionDesktopApi(transport);
  const other = createCollectionDesktopApi(new Transport(2, handlers));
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
    allowReplacement: () => {
      replace = true;
    },
    exported: () => exported
  };
}

test('collection IPC scans, browses, groups, assigns systems, relocates and removes logical releases', () =>
  withCollection(async ({ api, root, filename, romDirectory }) => {
    const progress: unknown[] = [];
    const unsubscribe = api.onCollectionScanProgress((update) => progress.push(update));
    assert.equal(await api.chooseCollectionFolder(), romDirectory);
    const scan = await api.scanCollection(romDirectory, 'nes', 'scan');
    assert.equal(scan.roms.length, 1);
    assert.equal(progress.length, 1);
    unsubscribe();
    const id = scan.roms[0].id;
    assert.equal((await api.getCollectionStatistics()).total.romCount, 1);
    assert.equal((await api.queryCollection(query, 'query')).items[0].id, id);
    assert.equal((await api.getCollectionFiles(id))[0].availability, 'available');
    const group = await api.createGameGroup('Group', [id]);
    assert.equal((await api.renameGameGroup(group.id, 'Renamed')).title, 'Renamed');
    assert.equal((await api.queryCollection({ ...query, gameId: group.id }, 'query2')).total, 1);
    await assert.rejects(api.setCollectionSystem('snes', [id, 'missing']), /ROM not found/);
    assert.equal((await api.getCollectionMetadata(id))?.systemId, 'nes');
    assert.equal(await api.setCollectionSystem('snes', [id, id]), 1);
    assert.equal((await api.queryCollection({ ...query, systemId: 'snes' }, 'query3')).total, 1);
    assert.equal(await api.setGameGroup(null, [id]), 1);
    assert.deepEqual(await api.listGameGroups(), []);
    const moved = path.join(root, 'moved');
    await mkdir(moved);
    await rename(filename, path.join(moved, 'Moved.nes'));
    await assert.rejects(api.relocateCollectionRom(id, moved, '../bad'), /Invalid collection relocation/);
    assert.equal((await api.relocateCollectionRom(id, moved, 'Moved.nes')).id, id);
    assert.equal(await api.removeCollectionRoms([id]), 1);
    assert.equal((await api.getCollectionStatistics()).total.romCount, 0);
    assert.equal(await readFile(path.join(moved, 'Moved.nes'), 'utf8'), 'rom');
  }));

test('collection IPC applies selected metadata and independent artwork types, and rejects unsafe input', () =>
  withCollection(async ({ api, transport, romDirectory, imageId }) => {
    const [rom] = (await api.scanCollection(romDirectory, 'nes', 'scan')).roms;
    const id = rom.id;
    assert.ok((await api.getReferenceCatalogues()).regions.some(({ code }) => code === 'JP'));
    const manual = await api.updateCollectionMetadata(id, {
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
      await assert.rejects(
        transport.invoke(channels.updateCollectionMetadata, id, raw),
        /Invalid collection metadata/
      );
    }
    await assert.rejects(api.updateCollectionMetadata(id, { genres: ['unknown'] }), /Unknown genres code/);
    assert.deepEqual(await api.getCollectionMetadata(id), manual);
    const [candidate] = await api.searchMetadata('example', 'Game', 'nes');
    assert.equal(
      (await api.applyCollectionMetadata('example', id, candidate.id, ['genres'])).title,
      'Curated'
    );
    assert.deepEqual((await api.getCollectionMetadata(id))?.genres, ['action']);
    assert.deepEqual(await api.listCollectionArtworkProviders(), [
      { id: 'images', name: 'Images', artworkTypes: ['boxart', 'logo'] }
    ]);
    assert.equal(
      await api.findCollectionArtwork('images', { system: 'nes', title: 'Game', type: 'logo' }),
      imageId
    );
    assert.equal(
      (await api.searchCollectionArtwork('images', { system: 'nes', query: 'Game', type: 'boxart' }))[0]
        .filename,
      imageId
    );
    await assert.rejects(
      api.assignCollectionArtwork(id, 'boxart', '../image.png'),
      /Invalid artwork filename/
    );
    assert.equal(await api.assignCollectionArtwork(id, 'boxart', imageId), true);
    assert.equal(await api.assignCollectionArtwork(id, 'logo', imageId), true);
    assert.equal(await api.removeCollectionArtwork(id, 'boxart'), true);
    assert.deepEqual(await api.listCollectionArtworks(id), [{ type: 'logo', filename: imageId }]);
    const enriched = await api.enrichCollectionMetadata(
      { systemId: null, artworkProviderId: 'images', artworkTypes: ['boxart'] },
      'enrich'
    );
    assert.equal(enriched.artworksAdded, 1);
    assert.equal((await api.getCollectionMetadata(id))?.description, 'Keep');
    await assert.rejects(
      api.enrichCollectionMetadata(
        { systemId: null, artworkProviderId: 'images', artworkTypes: ['fanart'] },
        'invalid'
      ),
      /does not support/
    );
  }));

test('collection DAT replacement is confirmed and inspection cancellation is sender-owned', () =>
  withCollection(async ({ api, other, romDirectory, started, allowReplacement }) => {
    const [rom] = (await api.scanCollection(romDirectory, 'nes', 'scan')).roms;
    const imported = await api.importCollectionDat();
    assert.ok(imported);
    assert.equal(await api.importCollectionDat(), null);
    assert.equal((await api.listCollectionDats()).length, 1);
    allowReplacement();
    assert.equal((await api.importCollectionDat())?.id, imported.id);
    const progress: unknown[] = [];
    const unsubscribe = api.onCollectionInspectionProgress((update) => progress.push(update));
    const inspection = api.inspectCollectionRom(rom.id, 'inspect');
    await started;
    assert.equal(progress.length, 1);
    assert.equal(await other.cancelCollectionInspection('inspect'), false);
    await assert.rejects(api.removeCollectionRoms([rom.id]), /already running/);
    const rejected = assert.rejects(inspection, { name: 'AbortError' });
    assert.equal(await api.cancelCollectionInspection('inspect'), true);
    await rejected;
    unsubscribe();
    assert.equal((await api.getCollectionIdentification(rom.id)).status, 'pending');
    assert.equal((await api.compareCollectionRom(rom.id, 1)).completeness.status, 'missing');
    assert.equal(await api.removeCollectionDat(imported.id), true);
    assert.deepEqual(await api.listCollectionDats(), []);
  }));

test('collection export IPC receives the normalized selection and protects the registered ROM directory', () =>
  withCollection(async ({ api, romDirectory, destination, exported }) => {
    const [rom] = (await api.scanCollection(romDirectory, 'nes', 'scan')).roms;
    await api.updateCollectionMetadata(rom.id, { releaseDate: '2000', genres: ['action'] });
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

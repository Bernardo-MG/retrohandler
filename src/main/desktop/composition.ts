import { ExportWorkflowService } from '../export/export-workflow-service';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { pathToFileURL } from 'node:url';
import { developmentRendererUrl, packagedRendererPath } from './window/renderer-paths';
import { IpcLifecycle } from '../ipc/ipc-lifecycle';
import { RomContentInspector, IdentificationService } from '../identification';
import { CompositeArchiveReader, SevenZipArchiveReader, ZipArchiveReader } from '../components/archives';
import { MAX_ROM_BYTES } from '../identification/rom/limits';
import type { ArtworkReferences } from '../../domain/repositories/artwork';
import { RomArtworkService } from '../metadata/rom-artwork-service';
import { LibraryService } from '../library/library-service';
import { GameGroupService } from '../library/game-group-service';
import { LibraryMetadataEditor } from '../metadata/rom-metadata-editor';
import { RomMetadataEnrichment } from '../metadata/rom-metadata-enrichment';
import { RomMetadataService } from '../metadata/rom-metadata-service';
import { RomScanService } from '../scanning/rom-scan-service';
import { LibraryOperations } from '../library/library-operations';
import { registerImageProtocol, type ImageProtocolOptions } from './protocols/image-protocol';
import {
  openLibraryDatabase,
  SqliteRomRepository,
  SqliteLibraryRepository,
  SqliteGameRepository,
  SqliteIdentificationReader,
  SqliteDatCatalogueRepository,
  SqliteRomMetadataRepository,
  SqliteReferenceCatalogueReader,
  SqliteRomArtworkRepository,
  SqliteLibraryExportRepository
} from '../database';
import { registerMetadataProviderIpc } from '../metadata/metadata-ipc';
import { registerLibraryIpc } from '../library/library-ipc';
import { registerIdentificationIpc } from '../identification/identification-ipc';
import { registerRomMetadataIpc } from '../metadata/rom-metadata-ipc';
import { ImageCache } from '../components/images';
import { HttpClient } from '../components/http/http-client';
import { Registry } from '../components/registry';
import type { ArtworkProvider, MetadataCatalogueManager, MetadataProvider } from '../plugins/capabilities';
import { LaunchBox } from '../plugins/implementations/launchbox';
import { Libretro } from '../plugins/implementations/libretro';
import { ExportInputPreparer, ExportService } from '../export';
import { registerExportIpc } from '../export/export-ipc';
import { RetroPie } from '../plugins/implementations/retropie';
import { createBuiltinConfigurations } from './builtin-configurations';
import { resolveLibraryDatabasePath } from './library-database-path';
import type { PluginConfiguration } from '../plugins/configuration/plugin-configuration';
import type { MappingConfigurationSnapshot } from '../../contracts/plugins/configuration';
import { listPlugins } from '../plugins/plugin-info';
import { registerPluginConfigurationsIpc } from '../plugins/plugins-ipc';
import { registerMetadataCatalogueIpc } from '../metadata/metadata-catalogue-ipc';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { SettingsStore } from '../settings/settings-store';
import { StorageService } from '../settings/storage-service';
import { registerSettingsIpc } from '../settings/settings-ipc';
import { SystemConfigurationStore } from '../systems/system-configuration-store';
import { registerSystemsIpc } from '../systems/systems-ipc';
import { RomScanner } from '../scanning';
import { SqliteRomValidationRepository } from '../database/repositories/rom-validation';
import { CartridgeValidationService } from '../identification/rom/cartridge-validation-service';
import { registerValidationIpc } from '../identification/validation-ipc';

export const ARTWORK_PROTOCOL_OPTIONS: Readonly<ImageProtocolOptions> = {
  scheme: 'retro-art',
  hostname: 'cover',
  maxAgeSeconds: 86400
};

function createArchiveReader(): CompositeArchiveReader {
  return new CompositeArchiveReader([
    new ZipArchiveReader({
      maxArchiveBytes: Number.MAX_SAFE_INTEGER,
      maxEntryBytes: MAX_ROM_BYTES
    }),
    new SevenZipArchiveReader()
  ]);
}

function createDesktopDependencies(root: string) {
  const systems = new SystemConfigurationStore(new JsonConfigurationFile(path.join(root, 'systems.json')));
  const catalogue = () => systems.catalogue();
  const pluginConfigurations = createBuiltinConfigurations(root);
  const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
  for (const configuration of Object.values(pluginConfigurations)) {
    configurations.register(configuration);
    const { warning } = configuration.snapshot();
    if (warning) {
      console.warn(warning);
    }
  }
  const settings = new SettingsStore(new JsonConfigurationFile(path.join(root, 'settings.json')));
  const artwork = new ImageCache(path.join(root, 'artwork'), {
    maxImageBytes: 5 * 1024 * 1024,
    retentionMs: 7 * 24 * 60 * 60 * 1000,
    temporaryRetentionMs: 24 * 60 * 60 * 1000
  });
  const http = new HttpClient();
  const metadataProviders = new Registry<MetadataProvider>();
  const artworkProviders = new Registry<ArtworkProvider>();
  const launchBox = new LaunchBox(
    path.join(root, 'plugins', 'launchbox', 'launchbox.sqlite'),
    http,
    catalogue,
    () => pluginConfigurations.launchbox.mappings
  );
  metadataProviders.register(launchBox);
  const metadataCatalogues = new Registry<MetadataCatalogueManager>();
  metadataCatalogues.register(launchBox);
  artworkProviders.register(
    new Libretro(artwork, http, catalogue, () => pluginConfigurations.libretro.mappings)
  );
  const retroPie = new RetroPie(artwork, catalogue, () => pluginConfigurations.retropie.mappings);
  const operations = new LibraryOperations();

  return {
    systems,
    catalogue,
    configurations,
    settings,
    artwork,
    metadataProviders,
    artworkProviders,
    metadataCatalogues,
    retroPie,
    operations
  };
}

function registerCommonDesktopIpc(
  dependencies: ReturnType<typeof createDesktopDependencies> & { ipc: IpcLifecycle<IpcMainInvokeEvent> },
  databasePath: string,
  artworkReferences: ArtworkReferences,
  exportServices: Registry<ExportService>
): void {
  const { settings, artwork, configurations, metadataCatalogues, ipc } = dependencies;
  registerSettingsIpc(
    settings,
    new StorageService(databasePath, settings.filePath, artwork, artworkReferences, () =>
      metadataCatalogues.list()
    ),
    ipc
  );
  registerPluginConfigurationsIpc(configurations, ipc, () =>
    listPlugins(
      {
        metadata: dependencies.metadataProviders.list(),
        artwork: dependencies.artworkProviders.list(),
        export: exportServices.list(),
        'metadata-catalogue': metadataCatalogues.list()
      },
      configurations.list()
    )
  );
  registerMetadataCatalogueIpc(metadataCatalogues, ipc, ipc.signal, async (name) => {
    const confirmation = await dialog.showMessageBox({
      type: 'warning',
      title: 'Clear metadata catalogue',
      message: `Remove the local ${name} catalogue?`,
      detail:
        'Metadata search will require a new catalogue download. Saved ROM metadata and artwork are retained.',
      buttons: ['Cancel', 'Remove catalogue'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    return confirmation.response === 1;
  });
}

/** Desktop composition and IPC registration. */
export async function createDesktop(root: string) {
  const databasePath = resolveLibraryDatabasePath(root);
  const rendererUrl =
    developmentRendererUrl(app.isPackaged, process.env.VITE_DEV_SERVER_URL) ??
    pathToFileURL(packagedRendererPath(path.join(__dirname, 'window'))).href;
  const ipc = new IpcLifecycle<IpcMainInvokeEvent>(ipcMain, (event) => {
    const frame = event.senderFrame;
    return (
      !event.sender.isDestroyed() &&
      BrowserWindow.fromWebContents(event.sender) !== null &&
      frame !== null &&
      frame === event.sender.mainFrame &&
      frame.url === new URL(rendererUrl).href
    );
  });
  const database = openLibraryDatabase(databasePath);
  try {
    const dependencies = createDesktopDependencies(root);
    const {
      catalogue,
      settings,
      artwork,
      artworkProviders,
      metadataProviders,
      metadataCatalogues,
      retroPie,
      operations
    } = dependencies;
    const roms = new SqliteRomRepository(database.executor);
    const reader = new SqliteLibraryRepository(database.executor);
    const games = new SqliteGameRepository(database.executor);
    const metadata = createMetadataEditor(database.executor);
    const artworkReferences = new SqliteRomArtworkRepository(database.executor);
    const validations = new SqliteRomValidationRepository(database.executor);
    const identification = new IdentificationService(
      new SqliteIdentificationReader(database.executor),
      new SqliteDatCatalogueRepository(database.executor),
      roms,
      validations
    );
    const library = new LibraryService(reader, identification, roms);
    const scanner = new RomScanService(roms, new RomScanner(catalogue));
    const artworkService = new RomArtworkService(artworkReferences, artwork);
    const metadataService = new RomMetadataService(metadata);
    const enrichment = new RomMetadataEnrichment(metadata, artworkService);
    const exportLibrary = new SqliteLibraryExportRepository(database.executor);
    const exportServices = new Registry<ExportService>();
    exportServices.register(
      new ExportService(new ExportInputPreparer(exportLibrary, exportLibrary), retroPie, retroPie)
    );
    registerLibraryIpc(
      { library, scanner, groups: new GameGroupService(games, reader) },
      ipc,
      dialog,
      operations,
      ipc.signal
    );
    registerIdentificationIpc(
      identification,
      ipc,
      dialog,
      operations,
      ipc.signal,
      (id) => !!catalogue().get(id)
    );
    registerValidationIpc(
      new CartridgeValidationService(
        new SqliteIdentificationReader(database.executor),
        new RomContentInspector(createArchiveReader()),
        validations,
        roms,
        new SqliteDatCatalogueRepository(database.executor),
        catalogue
      ),
      validations,
      ipc,
      operations,
      ipc.signal
    );
    registerMetadataProviderIpc(metadataProviders, ipc, ipc.signal);
    registerRomMetadataIpc(
      {
        metadata,
        metadataService,
        artwork: artworkService,
        enrichment,
        metadataProviders,
        artworkProviders,
        catalogues: metadataCatalogues
      },
      ipc,
      operations,
      ipc.signal
    );
    registerExportIpc(new ExportWorkflowService(exportServices), ipc, dialog, operations);
    registerSystemsIpc(dependencies.systems, ipc, operations, () => [
      ...library.statistics().systems.map(({ systemId }) => systemId),
      ...identification.listDats().map(({ systemId }) => systemId)
    ]);
    registerCommonDesktopIpc({ ...dependencies, ipc }, databasePath, artworkReferences, exportServices);
    const unregisterImages = registerImageProtocol(artwork, ARTWORK_PROTOCOL_OPTIONS);
    let closing: Promise<void> | undefined;
    function close(): Promise<void> {
      closing ??= ipc.stop().finally(() => {
        try {
          unregisterImages();
        } finally {
          database.close();
        }
      });
      return closing;
    }
    return { settings, close };
  } catch (error) {
    try {
      await ipc.stop();
    } finally {
      database.close();
    }
    throw error;
  }
}

function createMetadataEditor(
  executor: ConstructorParameters<typeof SqliteRomMetadataRepository>[0]
): LibraryMetadataEditor {
  const references = new SqliteReferenceCatalogueReader(executor);
  const repository = new SqliteRomMetadataRepository(executor, undefined, references);
  return new LibraryMetadataEditor(repository, repository, references);
}

import path from 'node:path';
import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IpcLifecycle } from '../ipc/ipc-lifecycle';
import { registerLibraryIpc } from '../ipc/library-ipc';
import { registerIdentificationIpc } from '../ipc/identification-ipc';
import { CollectionContentInspector, CollectionIdentificationService, IdentificationService } from '../identification';
import { DatReader } from '../identification/dat/dat-reader';
import { ArchivedRomFingerprint } from '../identification/rom/archived-rom-fingerprint';
import { DirectRomFingerprint } from '../identification/rom/direct-rom-fingerprint';
import { RomFingerprintReader } from '../identification/rom/rom-fingerprint-reader';
import { CompositeArchiveReader, SevenZipArchiveReader, ZipArchiveReader } from '../components/archives';
import { MAX_ROM_BYTES } from '../identification/rom/archive-rom-selection';
import { FingerprintReader } from '../components/hashing/fingerprint-reader';
import type { ArtworkReferences, IdentificationRepository } from '../contracts/persistence';
import {
  CollectionArtworkService, CollectionEnrichment, CollectionLibraryService, CollectionMetadataEnrichment,
  CollectionMetadataService, CollectionScanService, FileSystemLibraryService, LibraryOperations
} from '../services/library';
import { registerImageProtocol, type ImageProtocolOptions } from './protocols/image-protocol';
import {
  openDatabase,
  openCollectionDatabase,
  SqliteCollectionRepository,
  SqliteCollectionLibraryRepository,
  SqliteCollectionIdentificationRepository,
  SqliteCollectionMetadataRepository,
  SqliteCollectionArtworkRepository,
  SqliteCollectionExportRepository,
  SqliteRomSourceRepository,
  SqliteRomRepository,
  SqliteIdentificationRepository,
  SqliteMetadataRepository
} from '../database';
import { registerEnrichmentIpc } from '../ipc/enrichment-ipc';
import { registerMetadataIpc, registerMetadataProviderIpc } from '../ipc/metadata-ipc';
import { registerCollectionLibraryIpc } from '../ipc/collection-library-ipc';
import { registerCollectionIdentificationIpc } from '../ipc/collection-identification-ipc';
import { registerCollectionMetadataIpc } from '../ipc/collection-metadata-ipc';
import { ImageCache } from '../components/images';
import { HttpClient } from '../components/http/http-client';
import { Registry } from '../components/registry';
import type { ArtworkProvider, MetadataCatalogueManager, MetadataProvider } from '../plugins/capabilities';
import { LaunchBox } from '../plugins/implementations/launchbox';
import { Libretro } from '../plugins/implementations/libretro';
import { ExportInputPreparer, ExportService, type CollectionExportEntry } from '../plugins/export';
import { registerExportIpc } from '../ipc/export-ipc';
import { RetroPie } from '../plugins/implementations/retropie';
import { createBuiltinConfigurations } from './builtin-configurations';
import { resolveLibraryDatabasePath } from './library-database-path';
import type { PluginConfiguration } from '../plugins/configuration/plugin-configuration';
import type { MappingConfigurationSnapshot } from '../../contracts/plugins/configuration';
import { registerPluginConfigurationsIpc } from '../ipc/plugins-ipc';
import { registerMetadataCatalogueIpc } from '../ipc/metadata-catalogue-ipc';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { SettingsStore } from '../settings/settings-store';
import { registerSettingsIpc } from '../settings/settings-ipc';
import { SystemConfigurationStore } from '../systems/system-configuration-store';
import { registerSystemsIpc } from '../ipc/systems-ipc';
import { RomFormats } from '../rom/rom-formats';
import { LogicalRomScanner, RomScanner } from '../scanner';

export const ARTWORK_PROTOCOL_OPTIONS: Readonly<ImageProtocolOptions> = {
  scheme: 'retro-art',
  hostname: 'cover',
  maxAgeSeconds: 86400
};

function createIdentificationService(
  repository: IdentificationRepository,
  formats: RomFormats
): IdentificationService {
  const reader = new FingerprintReader();
  const archives = createArchiveReader();
  const fingerprints = new RomFingerprintReader([
    new DirectRomFingerprint(repository, reader, formats),
    new ArchivedRomFingerprint(archives, reader, formats)
  ]);
  return new IdentificationService(repository, fingerprints, new DatReader());
}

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
  const ipc = new IpcLifecycle<IpcMainInvokeEvent>(ipcMain);
  return { systems, catalogue, configurations, settings, artwork, metadataProviders, artworkProviders, metadataCatalogues, retroPie, operations, ipc };
}

function registerCommonDesktopIpc(
  dependencies: ReturnType<typeof createDesktopDependencies>,
  databasePath: string,
  artworkReferences: ArtworkReferences
): void {
  const { systems, settings, artwork, configurations, metadataCatalogues, ipc } = dependencies;
  registerSystemsIpc(systems, ipc);
  registerSettingsIpc(settings, databasePath, artwork, artworkReferences, ipc);
  registerPluginConfigurationsIpc(configurations, ipc);
  registerMetadataCatalogueIpc(metadataCatalogues, ipc, ipc.signal);
  registerImageProtocol(artwork, ARTWORK_PROTOCOL_OPTIONS);
}

/** Compose and register the same desktop capabilities for normal startup and package verification. */
export function createDesktop(root: string) {
  const databasePath = resolveLibraryDatabasePath(root);
  const database = openDatabase(databasePath);
  try {
    const dependencies = createDesktopDependencies(root);
    const { catalogue, settings, artworkProviders, metadataProviders, metadataCatalogues, retroPie, operations, ipc } = dependencies;
    const romSources = new SqliteRomSourceRepository(database.executor);
    const metadata = new SqliteMetadataRepository(database.executor);
    const roms = new SqliteRomRepository(database.executor);
    const scanner = new FileSystemLibraryService(romSources, new RomScanner(catalogue));
    const identification = createIdentificationService(
      new SqliteIdentificationRepository(database.executor),
      new RomFormats(catalogue)
    );
    const exportServices = new Registry<ExportService>();
    exportServices.register(new ExportService(new ExportInputPreparer(roms, romSources), retroPie, retroPie));
    registerLibraryIpc({ scanner, romSources, roms, systemOverrides: metadata, operations }, ipc, ipc.signal);
    registerIdentificationIpc(identification, roms, ipc, dialog, operations, ipc.signal);
    registerMetadataIpc({ metadataProviders, repository: metadata, artwork: artworkProviders }, ipc, operations);
    registerEnrichmentIpc(
      new CollectionEnrichment(roms, metadata), metadataProviders, artworkProviders, metadataCatalogues,
      ipc, operations, ipc.signal
    );
    registerExportIpc(exportServices, ipc, dialog, operations);
    registerCommonDesktopIpc(dependencies, databasePath, metadata);
    return { database, settings, ipc };
  } catch (error) {
    database.close();
    throw error;
  }
}

/** Collection composition, activated together with the new renderer and preload at cutover. */
export function createCollectionDesktop(root: string) {
  const databasePath = resolveLibraryDatabasePath(root);
  const database = openCollectionDatabase(databasePath);
  try {
    const dependencies = createDesktopDependencies(root);
    const { catalogue, settings, artwork, artworkProviders, metadataProviders, metadataCatalogues, retroPie, operations, ipc } = dependencies;
    const roms = new SqliteCollectionRepository(database.executor);
    const groups = new SqliteCollectionLibraryRepository(database.executor);
    const metadata = new SqliteCollectionMetadataRepository(database.executor);
    const artworkReferences = new SqliteCollectionArtworkRepository(database.executor);
    const identification = new CollectionIdentificationService(
      new SqliteCollectionIdentificationRepository(database.executor),
      new CollectionContentInspector(createArchiveReader())
    );
    const library = new CollectionLibraryService(groups, identification);
    const scanner = new CollectionScanService(roms, new LogicalRomScanner(catalogue));
    const artworkService = new CollectionArtworkService(artworkReferences, artwork);
    const metadataService = new CollectionMetadataService(metadata);
    const enrichment = new CollectionMetadataEnrichment(metadata, artworkService);
    const exportLibrary = new SqliteCollectionExportRepository(database.executor);
    const exportServices = new Registry<ExportService<CollectionExportEntry>>();
    exportServices.register(new ExportService(new ExportInputPreparer(exportLibrary, exportLibrary), retroPie, retroPie));
    registerCollectionLibraryIpc({ library, scanner, roms, groups }, ipc, dialog, operations, ipc.signal);
    registerCollectionIdentificationIpc(identification, ipc, dialog, operations, ipc.signal);
    registerMetadataProviderIpc(metadataProviders, ipc);
    registerCollectionMetadataIpc({
      metadata, metadataService, artwork: artworkService, enrichment, metadataProviders, artworkProviders,
      catalogues: metadataCatalogues
    }, ipc, operations, ipc.signal);
    registerExportIpc(exportServices, ipc, dialog, operations);
    registerCommonDesktopIpc(dependencies, databasePath, artworkReferences);
    return { database, settings, ipc };
  } catch (error) {
    database.close();
    throw error;
  }
}

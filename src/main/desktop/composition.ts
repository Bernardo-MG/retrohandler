import path from 'node:path';
import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IpcLifecycle } from '../ipc/ipc-lifecycle';
import { registerLibraryIpc } from '../ipc/library-ipc';
import { registerIdentificationIpc } from '../ipc/identification-ipc';
import { IdentificationService } from '../identification';
import { DatReader } from '../identification/dat/dat-reader';
import { ArchivedRomFingerprint } from '../identification/rom/archived-rom-fingerprint';
import { DirectRomFingerprint } from '../identification/rom/direct-rom-fingerprint';
import { RomFingerprintReader } from '../identification/rom/rom-fingerprint-reader';
import { CompositeArchiveReader, SevenZipArchiveReader, ZipArchiveReader } from '../components/archives';
import { MAX_ROM_BYTES } from '../identification/rom/archive-rom-selection';
import { FingerprintReader } from '../components/hashing/fingerprint-reader';
import type { IdentificationRepository } from '../contracts/persistence';
import { FileSystemLibraryService, LibraryOperations } from '../services/library';
import { registerImageProtocol, type ImageProtocolOptions } from './protocols/image-protocol';
import {
  openDatabase,
  SqliteRomSourceRepository,
  SqliteRomRepository,
  SqliteIdentificationRepository,
  SqliteMetadataRepository
} from '../database';
import { registerMetadataIpc } from '../ipc/metadata-ipc';
import { ImageCache } from '../components/images';
import { HttpClient } from '../components/http/http-client';
import { Registry } from '../components/registry';
import type { ArtworkProvider, MetadataCatalogueManager, MetadataProvider } from '../plugins/capabilities';
import {
  MAX_LAUNCHBOX_ARCHIVE_BYTES,
  MAX_LAUNCHBOX_XML_BYTES,
  LaunchBoxCatalogueManager,
  LaunchBoxStorage,
  LaunchBoxCatalogueWriter,
  LaunchBoxDownloader,
  LaunchBoxGameReader,
  LaunchBoxProvider,
  SqliteLaunchBoxRepository
} from '../plugins/implementations/launchbox';
import {
  LibretroCatalogue,
  LibretroProvider,
  LibretroPlatformResolver,
  LibretroTitleMatcher
} from '../plugins/implementations/libretro';
import { ExportInputPreparer, ExportService } from '../plugins/export';
import { registerExportIpc } from '../ipc/export-ipc';
import {
  RetroPieExporter,
  RetroPieExportValidator,
  RetroPiePlatformResolver
} from '../plugins/implementations/retropie';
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
import { RomScanner } from '../scanner';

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
  const archives = new CompositeArchiveReader([
    new ZipArchiveReader({
      maxArchiveBytes: Number.MAX_SAFE_INTEGER,
      maxEntryBytes: MAX_ROM_BYTES
    }),
    new SevenZipArchiveReader()
  ]);
  const fingerprints = new RomFingerprintReader([
    new DirectRomFingerprint(repository, reader, formats),
    new ArchivedRomFingerprint(archives, reader, formats)
  ]);
  return new IdentificationService(repository, fingerprints, new DatReader());
}

/** Compose and register the same desktop capabilities for normal startup and package verification. */
export function createDesktop(root: string) {
  const databasePath = resolveLibraryDatabasePath(root);
  const systems = new SystemConfigurationStore(new JsonConfigurationFile(path.join(root, 'systems.json')));
  const catalogue = () => systems.catalogue();
  const formats = new RomFormats(catalogue);
  const database = openDatabase(databasePath);
  try {
    const plugins = createBuiltinConfigurations(root);
    const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
    for (const configuration of Object.values(plugins)) {
      configurations.register(configuration);
      const { warning } = configuration.snapshot();
      if (warning) {
        console.warn(warning);
      }
    }
    const romSources = new SqliteRomSourceRepository(database.executor);
    const metadata = new SqliteMetadataRepository(database.executor);
    const roms = new SqliteRomRepository(database.executor);
    const scanner = new FileSystemLibraryService(romSources, new RomScanner(catalogue));
    const settings = new SettingsStore(new JsonConfigurationFile(path.join(root, 'settings.json')));
    const artwork = new ImageCache(path.join(root, 'artwork'), {
      maxImageBytes: 5 * 1024 * 1024,
      retentionMs: 7 * 24 * 60 * 60 * 1000,
      temporaryRetentionMs: 24 * 60 * 60 * 1000
    });
    const identification = createIdentificationService(
      new SqliteIdentificationRepository(database.executor),
      formats
    );

    const http = new HttpClient();
    const metadataProviders = new Registry<MetadataProvider>();
    const artworkProviders = new Registry<ArtworkProvider>();
    const exportServices = new Registry<ExportService>();
    const launchBoxPath = path.join(root, 'plugins', 'launchbox', 'launchbox.sqlite');
    const launchBoxStorage = new LaunchBoxStorage(launchBoxPath);
    const launchBoxWriter = new LaunchBoxCatalogueWriter(launchBoxPath);
    // Normal startup holds the single-instance lock; package smoke uses an isolated directory.
    try {
      launchBoxWriter.recoverAbandonedFiles();
    } catch (error) {
      console.warn('LaunchBox abandoned catalogue cleanup failed.', error);
    }
    const launchBoxRepository = new SqliteLaunchBoxRepository(
      launchBoxStorage,
      catalogue,
      () => plugins.launchbox.snapshot().mappings
    );
    // Downloaded metadata must use the restricted reader without external fallback.
    const catalogueArchives = new ZipArchiveReader({
      maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
      maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
    });
    metadataProviders.register(new LaunchBoxProvider(launchBoxRepository));
    const metadataCatalogues = new Registry<MetadataCatalogueManager>();
    metadataCatalogues.register(
      new LaunchBoxCatalogueManager(
        launchBoxWriter,
        new LaunchBoxDownloader(catalogueArchives, http),
        new LaunchBoxGameReader(),
        launchBoxStorage
      )
    );
    artworkProviders.register(
      new LibretroProvider(
        artwork,
        new LibretroCatalogue(http),
        (system) =>
          LibretroPlatformResolver.resolve(system, catalogue(), plugins.libretro.snapshot().mappings),
        new LibretroTitleMatcher(formats)
      )
    );
    exportServices.register(
      new ExportService(
        new ExportInputPreparer(roms, romSources),
        new RetroPieExporter(artwork),
        new RetroPieExportValidator(
          (overrides) =>
            new RetroPiePlatformResolver(overrides, catalogue(), plugins.retropie.snapshot().mappings)
        )
      )
    );

    const operations = new LibraryOperations();
    const ipc = new IpcLifecycle<IpcMainInvokeEvent>(ipcMain);
    registerSystemsIpc(systems, ipc);
    registerLibraryIpc({ scanner, romSources, roms, systemOverrides: metadata, operations }, ipc, ipc.signal);
    registerIdentificationIpc(identification, roms, ipc, dialog, operations, ipc.signal);
    registerSettingsIpc(settings, databasePath, artwork, metadata, ipc);
    registerMetadataIpc(
      {
        metadataProviders,
        repository: metadata,
        artwork: artworkProviders
      },
      ipc,
      operations
    );
    registerExportIpc(exportServices, ipc, dialog, operations);
    registerPluginConfigurationsIpc(configurations, ipc);
    registerMetadataCatalogueIpc(metadataCatalogues, ipc, ipc.signal);
    registerImageProtocol(artwork, ARTWORK_PROTOCOL_OPTIONS);

    return { database, settings, ipc };
  } catch (error) {
    database.close();
    throw error;
  }
}

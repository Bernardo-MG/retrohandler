import path from 'node:path';
import { dialog, ipcMain } from 'electron';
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
import { FileSystemLibraryService } from '../services/library';
import { registerImageProtocol, type ImageProtocolOptions } from './protocols/image-protocol';
import {
  openDatabase,
  createCollectionRepository,
  createRomRepository,
  createIdentificationRepository,
  createMetadataRepository,
  createLaunchBoxRepository
} from '../database';
import { registerMetadataIpc } from '../ipc/metadata-ipc';
import { ImageCache } from '../components/images';
import { HttpClient } from '../components/http/http-client';
import { Registry } from '../components/registry';
import type {
  ArtworkProvider,
  Exporter,
  MetadataCatalogueManager,
  MetadataProvider
} from '../plugins/capabilities';
import {
  MAX_LAUNCHBOX_ARCHIVE_BYTES,
  MAX_LAUNCHBOX_XML_BYTES,
  LaunchBoxCatalogue,
  LaunchBoxProvider
} from '../plugins/implementations/launchbox';
import {
  LibretroCatalogue,
  LibretroProvider,
  LibretroPlatformResolver,
  LibretroTitleMatcher
} from '../plugins/implementations/libretro';
import { ExportInputPreparer } from '../plugins/export';
import { registerExportIpc } from '../ipc/export-ipc';
import { RetroPieExporter, RetroPiePlatformResolver } from '../plugins/implementations/retropie';
import { createBuiltinConfigurations } from './builtin-configurations';
import type { PluginConfiguration } from '../plugins/configuration/plugin-configuration';
import type { MappingConfigurationSnapshot } from '../../contracts/plugins/configuration';
import { registerPluginConfigurationsIpc } from '../ipc/plugins-ipc';
import { registerMetadataCatalogueIpc } from '../ipc/metadata-catalogue-ipc';
import {
  registerArtworkDiscoveryIpc,
  registerExporterDiscoveryIpc,
  registerMetadataDiscoveryIpc
} from '../ipc/capability-discovery-ipc';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { SettingsStore } from '../settings/settings-store';
import { registerSettingsIpc } from '../settings/settings-ipc';
import { SystemConfigurationStore } from '../systems/system-configuration-store';
import { registerSystemsIpc } from '../ipc/systems-ipc';
import { RomFormats } from '../rom/rom-formats';
import type { SystemCatalogue } from '../systems';
import { RomScanner } from '../scanner';

export const ARTWORK_PROTOCOL_OPTIONS: Readonly<ImageProtocolOptions> = {
  scheme: 'retro-art',
  hostname: 'cover',
  maxAgeSeconds: 86400
};

function createIdentificationService(
  repository: IdentificationRepository,
  catalogue: () => SystemCatalogue
): IdentificationService {
  const formats = new RomFormats(catalogue);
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

/** One construction path for both the packaged smoke check and normal startup. */
export function createCore(root: string) {
  const databasePath = path.join(root, 'library.sqlite');
  const database = openDatabase(databasePath);
  try {
    const plugins = createBuiltinConfigurations(root);
    const metadataProviders = new Registry<MetadataProvider>();
    const artworkProviders = new Registry<ArtworkProvider>();
    const exporters = new Registry<Exporter>();
    for (const configuration of Object.values(plugins)) {
      const { warning } = configuration.snapshot();
      if (warning) {
        console.warn(warning);
      }
    }
    const systems = new SystemConfigurationStore(new JsonConfigurationFile(path.join(root, 'systems.json')));
    const catalogue = () => systems.catalogue();
    const collections = createCollectionRepository(database, catalogue);
    const metadata = createMetadataRepository(database, catalogue);
    const roms = createRomRepository(database);
    const scanner = new FileSystemLibraryService(collections, {
      scan: (folder, options) => RomScanner.forCatalogue(systems.catalogue()).scan(folder, options)
    });
    const settings = new SettingsStore(new JsonConfigurationFile(path.join(root, 'settings.json')));
    registerSystemsIpc(systems);
    const artwork = new ImageCache(path.join(root, 'artwork'), {
      maxImageBytes: 5 * 1024 * 1024,
      retentionMs: 7 * 24 * 60 * 60 * 1000,
      temporaryRetentionMs: 24 * 60 * 60 * 1000
    });
    registerLibraryIpc({ scanner, collections, roms, systemOverrides: metadata });
    registerIdentificationIpc(
      createIdentificationService(createIdentificationRepository(database), catalogue),
      collections,
      ipcMain,
      dialog
    );
    registerSettingsIpc(settings, databasePath, artwork, metadata);
    return {
      database,
      collections,
      roms,
      metadata,
      settings,
      artwork,
      systems,
      plugins,
      metadataProviders,
      artworkProviders,
      exporters
    };
  } catch (error) {
    database.close();
    throw error;
  }
}

export function registerDesktopFeatures(core: ReturnType<typeof createCore>): void {
  const {
    database,
    roms,
    metadata,
    artwork,
    systems,
    plugins,
    metadataProviders,
    artworkProviders,
    exporters
  } = core;
  const http = new HttpClient();
  const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
  for (const configuration of Object.values(plugins)) {
    configurations.register(configuration);
  }
  const catalogue = createLaunchBoxRepository(
    database,
    () => systems.catalogue(),
    () => plugins.launchbox.snapshot().mappings
  );
  // Downloaded metadata must use the restricted reader without external fallback.
  const catalogueArchives = new ZipArchiveReader({
    maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
    maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
  });
  metadataProviders.register(new LaunchBoxProvider(catalogue));
  const metadataCatalogues = new Registry<MetadataCatalogueManager>();
  metadataCatalogues.register(new LaunchBoxCatalogue(catalogue, catalogueArchives, http));
  const libretro = new LibretroProvider(
    artwork,
    new LibretroCatalogue(http),
    (system) =>
      LibretroPlatformResolver.resolve(system, systems.catalogue(), plugins.libretro.snapshot().mappings),
    new LibretroTitleMatcher(new RomFormats(() => systems.catalogue()))
  );
  artworkProviders.register(libretro);
  registerMetadataIpc(
    {
      metadataProviders,
      repository: metadata,
      artwork: artworkProviders
    },
    ipcMain
  );
  const exporter = new RetroPieExporter(
    new ExportInputPreparer(roms),
    artwork,
    (overrides) =>
      new RetroPiePlatformResolver(overrides, systems.catalogue(), plugins.retropie.snapshot().mappings)
  );
  exporters.register(exporter);
  registerExportIpc(exporters, ipcMain, dialog);
  registerExporterDiscoveryIpc(exporters);
  registerMetadataDiscoveryIpc(metadataProviders);
  registerArtworkDiscoveryIpc(artworkProviders);
  registerPluginConfigurationsIpc(configurations);
  registerMetadataCatalogueIpc(metadataCatalogues, ipcMain, dialog);
  registerImageProtocol(artwork, ARTWORK_PROTOCOL_OPTIONS);
}

import path from 'node:path';
import { registerLibraryIpc } from '../ipc/library-ipc';
import { registerIdentificationIpc } from '../ipc/identification-ipc';
import { IdentificationService } from '../identification';
import { DatReader } from '../identification/dat/dat-reader';
import { ArchivedRomFingerprint } from '../identification/rom/archived-rom-fingerprint';
import { DirectRomFingerprint } from '../identification/rom/direct-rom-fingerprint';
import { RomFingerprintReader } from '../identification/rom/rom-fingerprint-reader';
import { createArchiveReader, createRestrictedArchiveReader } from '../components/archives';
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
import { ArtworkService, MetadataService, type ArtworkProvider, type MetadataProvider } from '../metadata';
import {
  LaunchBoxCatalogueOperations,
  LaunchBoxCatalogueImporter,
  LaunchBoxCatalogueUpdater,
  MAX_LAUNCHBOX_ARCHIVE_BYTES,
  MAX_LAUNCHBOX_XML_BYTES,
  LaunchBoxProvider,
  validateLaunchBoxMappings
} from '../plugins/launchbox';
import {
  LibretroClient,
  LibretroProvider,
  LibretroPlatformResolver,
  validateLibretroMappings
} from '../plugins/libretro';
import { registerExportIpc } from '../ipc/export-ipc';
import { ExportService, type Exporter } from '../export';
import { RetroPieExporter, RetroPieLayout, validateRetroPieMappings } from '../plugins/retropie';
import { createBuiltinConfigurations } from '../plugins/builtin-configurations';
import { PluginActionService } from '../plugins/plugin-action-service';
import { MappingConfiguration, type PluginConfiguration } from '../plugins/plugin-configuration';
import { registerPluginActionsIpc, registerPluginConfigurationsIpc } from '../ipc/plugins-ipc';
import {
  registerArtworkDiscoveryIpc,
  registerExporterDiscoveryIpc,
  registerMetadataDiscoveryIpc
} from '../ipc/capability-discovery-ipc';
import { SettingsStore } from '../settings/settings-store';
import { registerSettingsIpc } from '../settings/settings-ipc';
import { SystemConfigurationStore } from '../systems/system-configuration-store';
import { registerSystemsIpc } from '../ipc/systems-ipc';
import { setRuntimeSystemCatalogue } from '../systems';
import { RomScanner } from '../scanner';

export const ARTWORK_PROTOCOL_OPTIONS: Readonly<ImageProtocolOptions> = {
  scheme: 'retro-art',
  hostname: 'cover',
  maxAgeSeconds: 86400
};

function createIdentificationService(repository: IdentificationRepository): IdentificationService {
  const reader = new FingerprintReader();
  const archives = createArchiveReader({
    maxArchiveBytes: Number.MAX_SAFE_INTEGER,
    maxEntryBytes: MAX_ROM_BYTES
  });
  const fingerprints = new RomFingerprintReader([
    new DirectRomFingerprint(repository, reader),
    new ArchivedRomFingerprint(archives, reader)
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
      if (configuration.warning) {
        console.warn(configuration.warning);
      }
    }
    const systems = new SystemConfigurationStore(path.join(root, 'systems.json'));
    setRuntimeSystemCatalogue(() => systems.catalogue());
    const collections = createCollectionRepository(database);
    const metadata = createMetadataRepository(database);
    const library = new FileSystemLibraryService(
      { collections, roms: createRomRepository(database), systemOverrides: metadata },
      {
        scan: (folder, options) => RomScanner.forCatalogue(systems.catalogue()).scan(folder, options)
      }
    );
    const settings = new SettingsStore(path.join(root, 'settings.json'));
    registerSystemsIpc(systems);
    const artwork = new ImageCache(path.join(root, 'artwork'), {
      maxImageBytes: 5 * 1024 * 1024,
      retentionMs: 7 * 24 * 60 * 60 * 1000,
      temporaryRetentionMs: 24 * 60 * 60 * 1000
    });
    registerLibraryIpc(library);
    registerIdentificationIpc(createIdentificationService(createIdentificationRepository(database)), library);
    registerSettingsIpc(settings, databasePath, artwork, metadata);
    return {
      database,
      library,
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
    library,
    metadata,
    artwork,
    systems,
    plugins,
    metadataProviders,
    artworkProviders,
    exporters
  } = core;
  const http = new HttpClient();
  const catalogue = createLaunchBoxRepository(database, () => plugins.launchbox.snapshot());
  const metadataProvider = new LaunchBoxProvider(catalogue);
  metadataProviders.register(metadataProvider);
  const metadataService = new MetadataService(metadata, metadataProviders);
  // Downloaded metadata must use the restricted reader without external fallback.
  const catalogueArchives = createRestrictedArchiveReader({
    maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
    maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
  });
  const launchBox = new LaunchBoxCatalogueUpdater(
    new LaunchBoxCatalogueImporter(catalogue),
    catalogueArchives,
    http
  );
  const actions = new PluginActionService();
  actions.register(metadataProvider.id, new LaunchBoxCatalogueOperations(launchBox).catalogueActions());
  const libretro = new LibretroProvider(artwork, new LibretroClient(http), (system) =>
    LibretroPlatformResolver.resolve(system, systems.catalogue(), plugins.libretro.snapshot())
  );
  artworkProviders.register(libretro);
  registerMetadataIpc({
    metadata: metadataService,
    artwork: new ArtworkService(artworkProviders)
  });
  const exporter = new RetroPieExporter(
    artwork,
    (overrides) => new RetroPieLayout(overrides, systems.catalogue(), plugins.retropie.snapshot())
  );
  exporters.register(exporter);
  registerExportIpc(new ExportService(library, exporters));
  const configurations = new Registry<PluginConfiguration>();
  configurations.register(
    new MappingConfiguration(
      metadataProvider.id,
      metadataProvider.name,
      'multiple',
      'Platform names',
      plugins.launchbox,
      validateLaunchBoxMappings
    )
  );
  configurations.register(
    new MappingConfiguration(
      libretro.id,
      libretro.name,
      'single',
      'Artwork platform',
      plugins.libretro,
      validateLibretroMappings
    )
  );
  configurations.register(
    new MappingConfiguration(
      exporter.id,
      exporter.name,
      'single',
      'Export folder',
      plugins.retropie,
      validateRetroPieMappings
    )
  );
  registerExporterDiscoveryIpc(exporters, configurations);
  registerMetadataDiscoveryIpc(metadataProviders, actions);
  registerArtworkDiscoveryIpc(artworkProviders);
  registerPluginConfigurationsIpc(configurations);
  registerPluginActionsIpc(actions);
  registerImageProtocol(artwork, ARTWORK_PROTOCOL_OPTIONS);
}

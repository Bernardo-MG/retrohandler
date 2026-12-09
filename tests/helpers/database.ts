import { LaunchBoxCatalogueWriter } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue-writer';
import path from 'node:path';
import { LaunchBoxStorage } from '../../src/main/plugins/implementations/launchbox/launchbox-storage';
import { SqliteLaunchBoxRepository } from '../../src/main/plugins/implementations/launchbox/sqlite-launchbox-repository';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import {
  openDatabase,
  createRomSourceRepository,
  createRomRepository,
  createIdentificationRepository,
  createMetadataRepository
} from '../../src/main/database';
import type { DatabaseFactory } from '../../src/main/components/sqlite';

/** Integration-test fixture. Production code constructs only the repositories it needs. */
export function openTestRepositories(file: string, adapter: DatabaseFactory) {
  const defaults = createDefaultSystemCatalogue();
  const systems = () => defaults;
  const database = openDatabase(file, adapter);
  const launchBoxPath = path.join(path.dirname(file), 'launchbox.sqlite');
  const launchBoxStorage = new LaunchBoxStorage(launchBoxPath, adapter);
  return {
    database,
    romSources: createRomSourceRepository(database),
    roms: createRomRepository(database),
    identification: createIdentificationRepository(database),
    metadata: createMetadataRepository(database),
    launchBoxWriter: new LaunchBoxCatalogueWriter(launchBoxPath, adapter),
    launchBoxStorage,
    launchBox: new SqliteLaunchBoxRepository(launchBoxStorage, systems)
  };
}

export type TestRepositories = ReturnType<typeof openTestRepositories>;

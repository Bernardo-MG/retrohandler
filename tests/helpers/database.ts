import { LaunchBoxCatalogueWriter } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue-writer';
import path from 'node:path';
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
  return {
    database,
    romSources: createRomSourceRepository(database),
    roms: createRomRepository(database),
    identification: createIdentificationRepository(database),
    metadata: createMetadataRepository(database),
    launchBoxWriter: new LaunchBoxCatalogueWriter(path.join(path.dirname(file), 'launchbox.sqlite'), adapter),
    launchBox: new SqliteLaunchBoxRepository(
      path.join(path.dirname(file), 'launchbox.sqlite'),
      systems,
      undefined,
      adapter
    )
  };
}

export type TestRepositories = ReturnType<typeof openTestRepositories>;

import { createDefaultSystemCatalogue } from '../../src/main/systems';
import { DatabaseConnection } from '../../src/main/database/database-connection';
import {
  createRomSourceRepository,
  createRomRepository,
  createIdentificationRepository,
  createMetadataRepository,
  createLaunchBoxRepository
} from '../../src/main/database';
import type { DatabaseFactory } from '../../src/main/database/sql/types';

/** Integration-test fixture. Production code constructs only the repositories it needs. */
export function openTestRepositories(file: string, adapter: DatabaseFactory) {
  const defaults = createDefaultSystemCatalogue();
  const systems = () => defaults;
  const database = DatabaseConnection.open(file, adapter);
  return {
    database,
    romSources: createRomSourceRepository(database),
    roms: createRomRepository(database),
    identification: createIdentificationRepository(database),
    metadata: createMetadataRepository(database, systems),
    launchBox: createLaunchBoxRepository(database, systems)
  };
}

export type TestRepositories = ReturnType<typeof openTestRepositories>;

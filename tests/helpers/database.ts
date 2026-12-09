import { createDefaultSystemCatalogue } from '../../src/main/systems';
import {
  openDatabase,
  createRomSourceRepository,
  createRomRepository,
  createIdentificationRepository,
  createMetadataRepository,
  createLaunchBoxRepository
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
    launchBox: createLaunchBoxRepository(database, systems)
  };
}

export type TestRepositories = ReturnType<typeof openTestRepositories>;

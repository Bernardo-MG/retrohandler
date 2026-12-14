import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import path from 'node:path';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import {
  openDatabase,
  SqliteRomSourceRepository,
  SqliteRomRepository,
  SqliteIdentificationRepository,
  SqliteMetadataRepository
} from '../../src/main/database';
import type { DatabaseFactory } from '../../src/main/components/sqlite';

/** Integration-test fixture. Production code constructs only the repositories it needs. */
export function openTestRepositories(file: string, adapter: DatabaseFactory) {
  const defaults = createDefaultSystemCatalogue();
  const systems = () => defaults;
  const database = openDatabase(file, adapter);
  const launchBoxPath = path.join(path.dirname(file), 'launchbox.sqlite');
  const launchBox = new LaunchBoxDatabase(launchBoxPath, adapter, systems);
  return {
    database,
    romSources: new SqliteRomSourceRepository(database.executor),
    roms: new SqliteRomRepository(database.executor),
    identification: new SqliteIdentificationRepository(database.executor),
    metadata: new SqliteMetadataRepository(database.executor),
    launchBox
  };
}

export type TestRepositories = ReturnType<typeof openTestRepositories>;

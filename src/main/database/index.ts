import path from 'node:path';
import { DatabaseConnection, QueryRegistry, type DatabaseFactory } from '../components/sqlite';
import { initializeSchema } from './schema';

export { createRomSourceRepository } from './repositories/rom-sources';
export { createIdentificationRepository } from './repositories/identification';
export { createLaunchBoxRepository } from './repositories/launchbox';
export { createMetadataRepository } from './repositories/metadata';
export { createRomRepository } from './repositories/roms';

export function openDatabase(filePath: string, createDatabase?: DatabaseFactory): DatabaseConnection {
  const registry = new QueryRegistry();
  registry.loadDirectory(path.join(__dirname, 'queries'));
  registry.load('schema', path.join(__dirname, 'schema', 'schema.sql'));
  const connection = DatabaseConnection.open(filePath, registry, createDatabase);
  try {
    initializeSchema(DatabaseConnection.executorFor(connection));
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

import path from 'node:path';
import { DatabaseConnection, SqlQueryRegistry, type DatabaseFactory } from '../components/sqlite';
import { initializeCollectionSchema } from './collection-schema';

export { SqliteCollectionIdentificationRepository } from './repositories/collection-identification';
export { SqliteCollectionExportRepository } from './repositories/collection-export';
export { SqliteCollectionRepository } from './repositories/collection';
export { SqliteCollectionLibraryRepository } from './repositories/collection-library';
export { SqliteCollectionMetadataRepository } from './repositories/collection-metadata';
export { SqliteCollectionArtworkRepository } from './repositories/collection-artwork';

export function openCollectionDatabase(
  filePath: string,
  createDatabase?: DatabaseFactory
): DatabaseConnection {
  const registry = new SqlQueryRegistry();
  registry.loadDirectory(path.join(__dirname, 'queries'));
  registry.load('collectionSchema', path.join(__dirname, 'schema', 'collection.sql'));
  const connection = DatabaseConnection.open(filePath, registry, createDatabase);
  try {
    initializeCollectionSchema(connection.executor);
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

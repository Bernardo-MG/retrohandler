import path from 'node:path';
import { DatabaseConnection, SqlQueryRegistry, type DatabaseFactory } from '../components/sqlite';
import { initializeSchema } from './schema';
import { initializeCollectionSchema } from './collection-schema';

export { SqliteRomSourceRepository } from './repositories/rom-sources';
export { SqliteIdentificationRepository } from './repositories/identification';
export { SqliteCollectionIdentificationRepository } from './repositories/collection-identification';
export { SqliteCollectionExportRepository } from './repositories/collection-export';
export { SqliteCollectionRepository } from './repositories/collection';
export { SqliteCollectionLibraryRepository } from './repositories/collection-library';
export { SqliteCollectionMetadataRepository } from './repositories/collection-metadata';
export { SqliteCollectionArtworkRepository } from './repositories/collection-artwork';
export { SqliteMetadataRepository } from './repositories/metadata';
export { SqliteRomRepository } from './repositories/roms';

export function openDatabase(filePath: string, createDatabase?: DatabaseFactory): DatabaseConnection {
  return openModel(filePath, createDatabase, false);
}

/** Prepared for the collection desktop cutover; no migration is performed. */
export function openCollectionDatabase(filePath: string, createDatabase?: DatabaseFactory): DatabaseConnection {
  return openModel(filePath, createDatabase, true);
}

function openModel(filePath: string, createDatabase: DatabaseFactory | undefined, collection: boolean): DatabaseConnection {
  const registry = new SqlQueryRegistry();
  registry.loadDirectory(path.join(__dirname, 'queries'));
  if (collection) {
    registry.load('collectionSchema', path.join(__dirname, 'schema', 'collection.sql'));
  } else {
    registry.load('schema', path.join(__dirname, 'schema', 'schema.sql'));
  }
  const connection = DatabaseConnection.open(filePath, registry, createDatabase);
  try {
    if (collection) {
      initializeCollectionSchema(connection.executor);
    } else {
      initializeSchema(connection.executor);
    }
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

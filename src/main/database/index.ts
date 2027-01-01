import path from 'node:path';
import { DatabaseConnection, SqlQueryRegistry, type DatabaseFactory } from '../components/sqlite';
import { initializeLibrarySchema } from './library-schema';

export { SqliteIdentificationReader } from './repositories/identification-reader';
export { SqliteDatCatalogueRepository } from './repositories/dat-catalogue';
export { SqliteLibraryExportRepository } from './repositories/library-export';
export { SqliteRomValidationRepository } from './repositories/rom-validation';
export { SqliteRomRepository } from './repositories/rom';
export { SqliteGameRepository } from './repositories/game';
export { SqliteLibraryRepository } from './repositories/library';
export { SqliteReferenceCatalogueReader } from './repositories/reference-catalogues';
export { SqliteRomMetadataRepository } from './repositories/rom-metadata';
export { SqliteRomArtworkRepository } from './repositories/rom-artwork';

export function openLibraryDatabase(filePath: string, createDatabase?: DatabaseFactory): DatabaseConnection {
  const registry = new SqlQueryRegistry();
  registry.loadDirectory(path.join(__dirname, 'queries'));
  registry.load('librarySchema', path.join(__dirname, 'schema', 'library.sql'));
  const connection = DatabaseConnection.open(filePath, registry, createDatabase);
  try {
    initializeLibrarySchema(connection.executor);
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

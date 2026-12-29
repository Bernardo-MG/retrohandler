import type { QueryExecutor } from '../components/sqlite';

const VERSION = 1;
const TABLES = [
  'companies',
  'dat_entries',
  'dat_fingerprints',
  'dat_games',
  'dat_sets',
  'games',
  'genres',
  'languages',
  'regions',
  'rom_artworks',
  'rom_contents',
  'rom_dat_matches',
  'rom_developers',
  'rom_files',
  'rom_fingerprints',
  'rom_genres',
  'rom_languages',
  'rom_metadata',
  'rom_publishers',
  'rom_regions',
  'roms'
] as const;

/** Open only a fresh database or the approved library schema, never an older model. */
export function initializeLibrarySchema(executor: QueryExecutor): void {
  executor.transaction(() => {
    const { user_version: version } = executor.findRequired<{ user_version: number }>('schema.readVersion');
    const objects = executor.findAll<{ name: string; type: string }>('schema.inspectDatabaseObjects');
    if (version === 0 && !objects.length) {
      executor.executeBatch('librarySchema.create');
      executor.setUserVersion(VERSION);
      return;
    }
    if (version !== VERSION) {
      throw new Error('Unsupported library database version. Back up the database and move it aside.');
    }
    const tables = objects
      .filter(({ type }) => type === 'table')
      .map(({ name }) => name)
      .sort();
    if (
      tables.length !== TABLES.length ||
      TABLES.some((table, index) => tables[index] !== table) ||
      objects.some(({ type }) => type !== 'table' && type !== 'index')
    ) {
      throw new Error(
        'Database does not match the library schema. Back it up and move it aside before starting.'
      );
    }
    if (executor.findOne('schema.findForeignKeyViolation') !== null) {
      throw new Error(
        'Library database contains invalid relationships. Back it up and move it aside before starting.'
      );
    }
    executor.executeBatch('schema.ensureContentFileIndex');
    if (!executor.findOne('schema.hasDescriptorEvidence')) {
      executor.executeBatch('schema.addDescriptorEvidence');
    }
  });
}

import type { QueryExecutor } from '../components/sqlite';

/** Initial release schema, stored in SQLite's user_version field. */
export const SCHEMA_VERSION = 1;

export function initializeSchema(executor: QueryExecutor): void {
  executor.transaction(() => {
    const { user_version: version } = executor.findRequired<{
      user_version: number;
    }>('schema.readVersion');

    if (version !== 0 && version !== SCHEMA_VERSION) {
      throw new Error(`Unsupported RetroHandler database schema version: ${version}`);
    }

    const objects = executor.findAll<{
      name: string;
    }>('schema.inspectObjects');
    if (objects.some((object) => object.name === 'schema_version')) {
      throw new Error(
        'Pre-release RetroHandler database detected. Back it up and move it aside before creating a new library.'
      );
    }

    if (version === SCHEMA_VERSION) {
      if (!objects.some((object) => object.name === 'rom_sources')) {
        throw new Error('Database does not match the initial release schema. Back it up and move it aside.');
      }
      return;
    }

    // Only an empty, unversioned database can be initialized.
    if (objects.length) {
      throw new Error('Cannot initialize an unversioned, nonempty database.');
    }

    executor.executeBatch('schema.create');
    executor.setUserVersion(SCHEMA_VERSION);
  });
}

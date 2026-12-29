-- name: readVersion
PRAGMA user_version;

-- name: inspectDatabaseObjects
SELECT
  name,
  type
FROM sqlite_master
WHERE name NOT GLOB 'sqlite_*';

-- name: findForeignKeyViolation
SELECT 1
FROM pragma_foreign_key_check
LIMIT 1;

-- name: ensureContentFileIndex
CREATE INDEX IF NOT EXISTS rom_contents_file ON rom_contents (file_id);

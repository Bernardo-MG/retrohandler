-- name: readVersion
PRAGMA user_version;

-- name: inspectCollectionObjects
SELECT
  name,
  type
FROM sqlite_master
WHERE name NOT GLOB 'sqlite_*';

-- name: findForeignKeyViolation
SELECT 1
FROM pragma_foreign_key_check
LIMIT 1;

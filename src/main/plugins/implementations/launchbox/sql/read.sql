-- name: search
SELECT id, title, platform, released, NULL AS slug
FROM games
WHERE normalized_title LIKE ? ESCAPE '!'
ORDER BY (normalized_title = ?) DESC,
  (normalized_platform IN (SELECT value FROM json_each(?))) DESC,
  normalized_title COLLATE NOCASE, title COLLATE BINARY, id
LIMIT 20;

-- name: getGame
SELECT id, title, platform, released, description, developer, publisher, genre
FROM games
WHERE id = ?;

-- name: readVersion
PRAGMA user_version;

-- name: inspectObjects
SELECT name, type, tbl_name FROM sqlite_master WHERE name NOT GLOB 'sqlite_*';

-- name: validateColumns
SELECT id, title, platform, released, description, developer, publisher, genre, normalized_title, normalized_platform
FROM games
LIMIT 0;

-- name: refreshInfo
SELECT count, url, etag, last_modified AS lastModified FROM refresh_info WHERE id = 1;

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
SELECT name FROM sqlite_master WHERE name NOT GLOB 'sqlite_*';

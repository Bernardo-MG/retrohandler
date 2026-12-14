-- name: search
SELECT id, title, platform, released, NULL AS slug
FROM games
WHERE title LIKE ? ESCAPE '!'
ORDER BY (title COLLATE NOCASE = ?) DESC,
  (platform COLLATE NOCASE IN (SELECT value FROM json_each(?))) DESC,
  title COLLATE NOCASE, title COLLATE BINARY, id
LIMIT 20;

-- name: searchExact
SELECT id, title, platform, released, NULL AS slug
FROM games
WHERE title COLLATE NOCASE = ?
  AND platform COLLATE NOCASE IN (SELECT value FROM json_each(?))
ORDER BY id
LIMIT 2;

-- name: getGame
SELECT id, title, platform, released, description, developer, publisher, genre
FROM games
WHERE id = ?;

-- name: readVersion
PRAGMA user_version;

-- name: validateColumns
SELECT id, title, platform, released, description, developer, publisher, genre
FROM games INDEXED BY games_lookup
LIMIT 0;

-- name: refreshInfo
SELECT count, url, etag, last_modified AS lastModified FROM refresh_info WHERE id = 1;

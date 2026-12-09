-- name: beginImport
BEGIN IMMEDIATE;

-- name: insertGame
INSERT OR REPLACE INTO games (
  id, title, platform, released, description, developer, publisher, genre, normalized_title
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: countGames
SELECT COUNT(*) AS n FROM games;

-- name: commitImport
COMMIT;

-- name: checkIntegrity
PRAGMA quick_check;

-- name: search
SELECT id, title, platform, released
FROM games
WHERE normalized_title = ?
   OR normalized_title LIKE ? ESCAPE '!'
LIMIT 300;

-- name: getGame
SELECT id, title, platform, released, description, developer, publisher, genre
FROM games
WHERE id = ?;

-- name: readVersion
PRAGMA user_version;

-- name: inspectObjects
SELECT name FROM sqlite_master WHERE name NOT GLOB 'sqlite_*';

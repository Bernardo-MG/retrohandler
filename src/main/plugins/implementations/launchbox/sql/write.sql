-- name: beginImport
BEGIN IMMEDIATE;

-- name: insertGame
INSERT OR REPLACE INTO games (
  id, title, platform, released, description, developer, publisher, genre, normalized_title, normalized_platform
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: countGames
SELECT COUNT(*) AS n FROM games;

-- name: commitImport
COMMIT;

-- name: checkIntegrity
PRAGMA quick_check;

-- name: saveRefreshInfo
INSERT INTO refresh_info (id, count, url, etag, last_modified) VALUES (1, ?, ?, ?, ?);

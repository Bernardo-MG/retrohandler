-- name: source
FROM roms r
LEFT JOIN games g ON g.id = r.game_id

-- name: details
LEFT JOIN rom_metadata m ON m.rom_id = r.id
LEFT JOIN rom_artworks a ON a.rom_id = r.id AND a.type = 'boxart'

-- name: files
LEFT JOIN (
  SELECT rom_id, COUNT(*) AS file_count, SUM(bytes) AS bytes
  FROM rom_files
  {{scope}}
  GROUP BY rom_id
) f ON f.rom_id = r.id

-- name: columns
r.id, r.game_id AS gameId, r.system_id AS systemId, r.title, r.version,
  r.path, r.entry_name AS entryName, g.title AS gameTitle,
  COALESCE(f.file_count, 0) AS fileCount, COALESCE(f.bytes, 0) AS bytes,
  m.release_date AS releaseDate, a.filename AS boxartFilename

-- name: filterSystem
r.system_id = ?

-- name: filterGame
r.game_id IS ?

-- name: filterSearch
(instr(lower(r.title), lower(?)) > 0 OR instr(lower(r.entry_name), lower(?)) > 0
  OR instr(lower(COALESCE(r.version, '')), lower(?)) > 0
  OR instr(lower(COALESCE(g.title, '')), lower(?)) > 0)

-- name: filterGenre
EXISTS (SELECT 1 FROM rom_genres x WHERE x.rom_id = r.id AND x.genre_code = ?)

-- name: filterRegion
EXISTS (SELECT 1 FROM rom_regions x WHERE x.rom_id = r.id AND x.region_code = ?)

-- name: filterLanguage
EXISTS (SELECT 1 FROM rom_languages x WHERE x.rom_id = r.id AND x.language_code = ?)

-- name: sortTitle
r.title COLLATE NOCASE

-- name: sortSystem
r.system_id

-- name: sortBytes
COALESCE(f.bytes, 0)

-- name: count
SELECT COUNT(*) AS total
{{source}}
{{where}};

-- name: page
SELECT {{columns}}
{{source}}
{{details}}
{{files}}
{{where}}
ORDER BY {{order}} {{direction}}, r.id ASC
LIMIT ? OFFSET ?;

-- name: matchingIds
SELECT r.id
{{source}}
{{files}}
{{where}}
ORDER BY {{order}} {{direction}}, r.id ASC;

-- name: findEntry
SELECT {{columns}}
{{source}}
{{details}}
{{files}}
WHERE r.id = ?;

-- name: statistics
SELECT {{system}} COUNT(*) AS romCount, COUNT(r.game_id) AS groupedRomCount,
  COUNT(DISTINCT r.game_id) AS gameCount,
  COALESCE(SUM(f.file_count), 0) AS fileCount, COALESCE(SUM(f.bytes), 0) AS bytes
{{source}}
{{files}}
{{grouping}};

-- name: insertGame
INSERT INTO games (title) VALUES (?) RETURNING id;

-- name: findGame
SELECT g.id, g.title, COUNT(r.id) AS romCount
FROM games g LEFT JOIN roms r ON r.game_id = g.id
WHERE g.id = ? GROUP BY g.id;

-- name: listGames
SELECT g.id, g.title, COUNT(r.id) AS romCount
FROM games g LEFT JOIN roms r ON r.game_id = g.id
GROUP BY g.id ORDER BY g.title COLLATE NOCASE, g.id;

-- name: renameGame
UPDATE games SET title = ? WHERE id = ?;

-- name: assignGame
UPDATE roms SET game_id = ? WHERE id = ?;

-- name: removeGame
DELETE FROM games WHERE id = ?;

-- name: assignSystem
UPDATE roms SET system_id = ? WHERE id = ?;

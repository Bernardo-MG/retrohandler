-- name: source
FROM roms r
LEFT JOIN games g ON g.id = r.game_id

-- name: details
LEFT JOIN rom_metadata m ON m.rom_id = r.id
LEFT JOIN rom_artworks a ON a.rom_id = r.id AND a.type = 'boxart'

-- name: columns
r.id, r.game_id AS gameId, r.system_id AS systemId, r.title, r.version,
  r.path, g.title AS gameTitle,
  m.release_date AS releaseDate, a.filename AS boxartFilename

-- name: filterSystem
r.system_id = ?

-- name: filterGame
r.game_id IS ?

-- name: filterSearch
(instr(lower(r.title), lower(?)) > 0
  OR EXISTS (SELECT 1 FROM rom_entry_points ep WHERE ep.rom_id = r.id AND instr(lower(ep.relative_path), lower(?)) > 0)
  OR EXISTS (SELECT 1 FROM rom_disks d WHERE d.rom_id = r.id AND instr(lower(d.relative_path), lower(?)) > 0)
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

-- name: count
SELECT COUNT(*) AS total
{{source}}
{{where}};

-- name: page
SELECT {{columns}}
{{source}}
{{details}}
{{where}}
ORDER BY {{order}} {{direction}}, r.id ASC
LIMIT ? OFFSET ?;

-- name: matchingIds
SELECT r.id
{{source}}
{{where}}
ORDER BY {{order}} {{direction}}, r.id ASC;

-- name: findEntry
SELECT {{columns}}
{{source}}
{{details}}
WHERE r.id = ?;

-- name: statistics
SELECT {{system}} COUNT(*) AS romCount, COUNT(r.game_id) AS groupedRomCount,
  COUNT(DISTINCT r.game_id) AS gameCount
{{source}}
{{grouping}};

-- name: findGame
SELECT g.id, g.title, COUNT(r.id) AS romCount
FROM games g LEFT JOIN roms r ON r.game_id = g.id
WHERE g.id = ? GROUP BY g.id;

-- name: listGames
SELECT g.id, g.title, COUNT(r.id) AS romCount
FROM games g LEFT JOIN roms r ON r.game_id = g.id
GROUP BY g.id ORDER BY g.title COLLATE NOCASE, g.id;

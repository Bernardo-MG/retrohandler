-- name: selectRoms
SELECT r.id, r.game_id AS gameId, r.system_id AS systemId, r.title, r.version,
  r.path, r.entry_name AS entryName, m.description, m.release_date AS releaseDate,
  m.max_players AS maxPlayers
FROM roms r
LEFT JOIN rom_metadata m ON m.rom_id = r.id
WHERE (? IS NULL OR r.system_id = ?)
ORDER BY r.system_id, r.title COLLATE NOCASE, r.id
LIMIT ?;

-- name: genreNames
SELECT g.name FROM genres g
JOIN rom_genres a ON a.genre_code = g.code
WHERE a.rom_id = ? ORDER BY g.code;

-- name: protectedRoots
SELECT DISTINCT path FROM roms ORDER BY path;

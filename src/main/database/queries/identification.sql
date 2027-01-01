-- name: findDatSet
SELECT id FROM dat_sets WHERE name = ? AND system_id = ?;

-- name: insertDatSet
INSERT INTO dat_sets (name, system_id) VALUES (?, ?) RETURNING id;

-- name: findDatIdentity
SELECT id, name, system_id AS systemId FROM dat_sets WHERE id = ?;

-- name: assignDatSystem
UPDATE dat_sets SET system_id = ? WHERE id = ?;

-- name: renameDat
UPDATE dat_sets SET name = ? WHERE id = ?;

-- name: deleteDatGames
DELETE FROM dat_games WHERE dat_id = ?;

-- name: removeDat
DELETE FROM dat_sets WHERE id = ?;

-- name: insertDatGame
INSERT INTO dat_games (dat_id, name, metadata) VALUES (?, ?, ?) RETURNING id;

-- name: updateDatParent
UPDATE dat_games SET parent_id = ? WHERE id = ?;

-- name: insertDatEntry
INSERT INTO dat_entries (game_id, filename) VALUES (?, ?) RETURNING id;

-- name: insertDatFingerprint
INSERT INTO dat_fingerprints (dat_entry_id, algorithm, hash) VALUES (?, ?, ?);

-- name: listDats
SELECT s.id, s.name, s.system_id AS systemId,
  (SELECT COUNT(*) FROM dat_games g WHERE g.dat_id = s.id) AS games,
  (SELECT COUNT(*) FROM dat_entries e JOIN dat_games g ON g.id = e.game_id WHERE g.dat_id = s.id) AS entries
FROM dat_sets s ORDER BY s.name, s.id;

-- name: definitions
SELECT g.id AS gameId, g.dat_id AS datId, s.name AS datName, g.name,
  g.parent_id AS parentId, g.metadata AS metadataJson, e.id AS entryId, e.filename, h.algorithm, h.hash
FROM dat_games g
JOIN dat_sets s ON s.id = g.dat_id
LEFT JOIN dat_entries e ON e.game_id = g.id
LEFT JOIN dat_fingerprints h ON h.dat_entry_id = e.id
WHERE {{scope}}
ORDER BY g.id, e.id, h.algorithm;

-- name: catalogueDefinitionsScope
g.dat_id = ? AND instr(lower(g.name), lower(?)) > 0

-- name: datGameScope
g.id = ?

-- name: queryDatGames
WITH games AS (
  SELECT g.id, g.name, g.parent_id AS parentId,
    CASE WHEN g.id IN (SELECT dat_game_id FROM rom_validations WHERE dat_id = ? AND dat_game_id IS NOT NULL)
      THEN 'verified' ELSE 'unmatched' END AS recordedCoverage
  FROM dat_games g WHERE g.dat_id = ? AND instr(lower(g.name), lower(?)) > 0
)
SELECT * FROM games WHERE recordedCoverage = COALESCE(?, recordedCoverage)
ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?;

-- name: countDatGames
WITH games AS (
  SELECT CASE WHEN g.id IN (SELECT dat_game_id FROM rom_validations WHERE dat_id = ? AND dat_game_id IS NOT NULL)
    THEN 'verified' ELSE 'unmatched' END AS recordedCoverage
  FROM dat_games g WHERE g.dat_id = ? AND instr(lower(g.name), lower(?)) > 0
)
SELECT COUNT(*) AS total FROM games WHERE recordedCoverage = COALESCE(?, recordedCoverage);

-- name: datCoverage
-- Count distinct matched definitions, not releases. The existing dat_id index
-- provides a bounded scan; the composite foreign key guarantees membership.
WITH counts AS (
  SELECT (SELECT COUNT(DISTINCT dat_game_id) FROM rom_validations WHERE dat_id = ?) AS verified,
    (SELECT COUNT(*) FROM dat_games WHERE dat_id = ?) AS total
)
SELECT verified, total - verified AS unmatched FROM counts;

-- name: matchingRomsForDatGame
SELECT DISTINCT r.id, r.game_id AS gameId, r.system_id AS systemId, r.title, r.version,
  r.path
FROM rom_validations v
JOIN roms r ON r.id = v.rom_id
WHERE v.dat_id = ? AND v.dat_game_id = ?
ORDER BY r.title COLLATE NOCASE, r.id;

-- name: gameIdsScope
g.id IN (SELECT value FROM json_each(?))

-- name: gameNames
SELECT id, name FROM dat_games WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id;

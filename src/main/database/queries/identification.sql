-- name: findDatSet
SELECT id FROM dat_sets WHERE name = ? AND system_id = ?;

-- name: insertDatSet
INSERT INTO dat_sets (name, system_id) VALUES (?, ?) RETURNING id;

-- name: findDatIdentity
SELECT id, name, system_id AS systemId FROM dat_sets WHERE id = ?;

-- name: assignDatSystem
UPDATE dat_sets SET system_id = ? WHERE id = ?;

-- name: deleteDatMatches
DELETE FROM rom_dat_matches WHERE dat_entry_id IN (
  SELECT e.id FROM dat_entries e JOIN dat_games g ON g.id = e.game_id WHERE g.dat_id = ?
);

-- name: deleteDatGames
DELETE FROM dat_games WHERE dat_id = ?;

-- name: removeDat
DELETE FROM dat_sets WHERE id = ?;

-- name: insertDatGame
INSERT INTO dat_games (dat_id, name) VALUES (?, ?) RETURNING id;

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

-- name: targetsForSystem
SELECT f.id, f.rom_id AS romId, f.relative_path AS relativePath, f.filename,
  f.bytes, f.modified_at AS modifiedAt, f.inspection_status AS inspectionStatus,
  r.path, r.entry_name AS entryName
FROM rom_files f JOIN roms r ON r.id = f.rom_id
WHERE r.system_id = ?
ORDER BY f.id;

-- name: targetsForRom
SELECT f.id, f.rom_id AS romId, f.relative_path AS relativePath, f.filename,
  f.bytes, f.modified_at AS modifiedAt, f.inspection_status AS inspectionStatus,
  r.path, r.entry_name AS entryName
FROM rom_files f JOIN roms r ON r.id = f.rom_id
WHERE f.rom_id = ?
ORDER BY f.id;

-- name: findTarget
SELECT f.id, f.rom_id AS romId, f.relative_path AS relativePath, f.filename,
  f.bytes, f.modified_at AS modifiedAt, f.inspection_status AS inspectionStatus,
  r.path, r.entry_name AS entryName
FROM rom_files f JOIN roms r ON r.id = f.rom_id
WHERE f.id = ?;

-- name: deleteContents
DELETE FROM rom_contents WHERE file_id = ?;

-- name: updateInspection
UPDATE rom_files SET bytes = ?, modified_at = ?, inspection_status = ? WHERE id = ?;

-- name: insertContent
INSERT INTO rom_contents (file_id, entry_path, bytes) VALUES (?, ?, ?) RETURNING id;

-- name: insertFingerprint
INSERT INTO rom_fingerprints (content_id, algorithm, hash) VALUES (?, ?, ?);

-- name: refreshMatches
INSERT INTO rom_dat_matches (content_id, dat_entry_id)
SELECT DISTINCT rf.content_id, df.dat_entry_id
FROM rom_fingerprints rf
JOIN dat_fingerprints df ON df.algorithm = rf.algorithm AND df.hash = rf.hash
JOIN rom_contents c ON c.id = rf.content_id
JOIN dat_entries e ON e.id = df.dat_entry_id
JOIN dat_games g ON g.id = e.game_id
JOIN dat_sets s ON s.id = g.dat_id
JOIN rom_files f ON f.id = c.file_id
JOIN roms r ON r.id = f.rom_id
WHERE {{scope}} AND r.system_id = s.system_id
  AND NOT EXISTS (
    SELECT 1 FROM rom_fingerprints otherRom
    JOIN dat_fingerprints otherDat ON otherDat.algorithm = otherRom.algorithm
    WHERE otherRom.content_id = rf.content_id AND otherDat.dat_entry_id = df.dat_entry_id
      AND otherRom.hash <> otherDat.hash
  );

-- name: deleteRomMatches
DELETE FROM rom_dat_matches WHERE content_id IN (
  SELECT c.id FROM rom_contents c JOIN rom_files f ON f.id = c.file_id WHERE f.rom_id = ?
);

-- name: matchRomScope
f.rom_id = ?

-- name: matchFileScope
c.file_id = ?

-- name: matchDatScope
g.dat_id = ?

-- name: contentsForRom
SELECT c.id, c.file_id AS fileId, c.entry_path AS entryPath, c.bytes, f.filename,
  h.algorithm, h.hash
FROM rom_contents c
JOIN rom_files f ON f.id = c.file_id
LEFT JOIN rom_fingerprints h ON h.content_id = c.id
WHERE f.rom_id = ?
ORDER BY c.id, h.algorithm;

-- name: matchesForRom
SELECT m.content_id AS contentId, m.dat_entry_id AS datEntryId, e.game_id AS gameId,
  CASE MAX(CASE rf.algorithm
    WHEN 'sha1' THEN 4 WHEN 'md5' THEN 3 WHEN 'chd_sha1' THEN 2 WHEN 'crc32' THEN 1 END)
    WHEN 4 THEN 'sha1' WHEN 3 THEN 'md5' WHEN 2 THEN 'chd_sha1' WHEN 1 THEN 'crc32'
  END AS algorithm
FROM rom_dat_matches m
JOIN rom_contents c ON c.id = m.content_id
JOIN rom_files f ON f.id = c.file_id
JOIN dat_entries e ON e.id = m.dat_entry_id
JOIN rom_fingerprints rf ON rf.content_id = m.content_id
JOIN dat_fingerprints df ON df.dat_entry_id = m.dat_entry_id
  AND df.algorithm = rf.algorithm AND df.hash = rf.hash
WHERE f.rom_id = ?
GROUP BY m.content_id, m.dat_entry_id, e.game_id
ORDER BY e.game_id, m.content_id, m.dat_entry_id;

-- name: definitions
SELECT g.id AS gameId, g.dat_id AS datId, s.name AS datName, g.name,
  g.parent_id AS parentId, e.id AS entryId, e.filename, h.algorithm, h.hash
FROM dat_games g
JOIN dat_sets s ON s.id = g.dat_id
LEFT JOIN dat_entries e ON e.game_id = g.id
LEFT JOIN dat_fingerprints h ON h.dat_entry_id = e.id
WHERE {{scope}}
ORDER BY g.id, e.id, h.algorithm;

-- name: definitionScope
g.id = ? AND s.system_id = (SELECT system_id FROM roms WHERE id = ?)

-- name: matchedDefinitionsScope
g.id IN (
  SELECT e.game_id FROM rom_dat_matches m
  JOIN dat_entries e ON e.id = m.dat_entry_id
  JOIN rom_contents c ON c.id = m.content_id
  JOIN rom_files f ON f.id = c.file_id
  WHERE f.rom_id = ?
)

-- name: catalogueDefinitionsScope
g.dat_id = ? AND instr(lower(g.name), lower(?)) > 0

-- name: datGameScope
g.id = ?

-- name: queryDatGames
SELECT id, name, parent_id AS parentId FROM dat_games
WHERE dat_id = ? AND instr(lower(name), lower(?)) > 0
ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?;

-- name: countDatGames
SELECT COUNT(*) AS total FROM dat_games
WHERE dat_id = ? AND instr(lower(name), lower(?)) > 0;

-- name: matchingRomsForDatGame
SELECT DISTINCT r.id, r.game_id AS gameId, r.system_id AS systemId, r.title, r.version,
  r.path, r.entry_name AS entryName
FROM dat_entries e
JOIN rom_dat_matches m ON m.dat_entry_id = e.id
JOIN rom_contents c ON c.id = m.content_id
JOIN rom_files f ON f.id = c.file_id
JOIN roms r ON r.id = f.rom_id
WHERE e.game_id = ?
ORDER BY r.title COLLATE NOCASE, r.id;

-- name: matchSystemScope
r.system_id = ?

-- name: deleteSystemMatches
DELETE FROM rom_dat_matches WHERE content_id IN (
  SELECT c.id FROM rom_contents c JOIN rom_files f ON f.id = c.file_id
  JOIN roms r ON r.id = f.rom_id WHERE r.system_id = ?
);

-- name: deleteFileMatches
DELETE FROM rom_dat_matches WHERE content_id IN (
  SELECT id FROM rom_contents WHERE file_id = ?
);

-- name: descriptorEvidence
SELECT descriptor_known AS known FROM roms WHERE id = ?;

-- name: targetsForRoms
SELECT f.id, f.rom_id AS romId, f.relative_path AS relativePath, f.filename,
  f.bytes, f.modified_at AS modifiedAt, f.inspection_status AS inspectionStatus,
  r.path, r.entry_name AS entryName
FROM rom_files f JOIN roms r ON r.id = f.rom_id
WHERE f.rom_id IN (SELECT value FROM json_each(?))
ORDER BY f.id;

-- name: contentsForRoms
SELECT c.id, c.file_id AS fileId, c.entry_path AS entryPath, c.bytes, f.filename,
  h.algorithm, h.hash
FROM rom_contents c
JOIN rom_files f ON f.id = c.file_id
LEFT JOIN rom_fingerprints h ON h.content_id = c.id
WHERE f.rom_id IN (SELECT value FROM json_each(?))
ORDER BY c.id, h.algorithm;

-- name: matchesForRoms
SELECT m.content_id AS contentId, m.dat_entry_id AS datEntryId, e.game_id AS gameId,
  CASE MAX(CASE rf.algorithm
    WHEN 'sha1' THEN 4 WHEN 'md5' THEN 3 WHEN 'chd_sha1' THEN 2 WHEN 'crc32' THEN 1 END)
    WHEN 4 THEN 'sha1' WHEN 3 THEN 'md5' WHEN 2 THEN 'chd_sha1' WHEN 1 THEN 'crc32'
  END AS algorithm
FROM rom_dat_matches m
JOIN rom_contents c ON c.id = m.content_id
JOIN rom_files f ON f.id = c.file_id
JOIN dat_entries e ON e.id = m.dat_entry_id
JOIN rom_fingerprints rf ON rf.content_id = m.content_id
JOIN dat_fingerprints df ON df.dat_entry_id = m.dat_entry_id
  AND df.algorithm = rf.algorithm AND df.hash = rf.hash
WHERE f.rom_id IN (SELECT value FROM json_each(?))
GROUP BY m.content_id, m.dat_entry_id, e.game_id
ORDER BY e.game_id, m.content_id, m.dat_entry_id;

-- name: descriptorEvidenceForRoms
SELECT id, descriptor_known AS known FROM roms WHERE id IN (SELECT value FROM json_each(?));

-- name: gameIdsScope
g.id IN (SELECT value FROM json_each(?))

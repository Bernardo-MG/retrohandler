-- name: listRoms
SELECT id, game_id AS gameId, system_id AS systemId, title, version, path,
  entry_name AS entryName
FROM roms
ORDER BY id;

-- name: listFiles
SELECT id, rom_id AS romId, relative_path AS relativePath, filename, bytes,
  modified_at AS modifiedAt, inspection_status AS inspectionStatus
FROM rom_files
ORDER BY id;

-- name: findRom
SELECT id, game_id AS gameId, system_id AS systemId, title, version, path,
  entry_name AS entryName
FROM roms
WHERE id = ?;

-- name: filesForRom
SELECT id, rom_id AS romId, relative_path AS relativePath, filename, bytes,
  modified_at AS modifiedAt, inspection_status AS inspectionStatus
FROM rom_files
WHERE rom_id = ?
ORDER BY relative_path, filename;

-- name: insertRom
INSERT INTO roms (id, system_id, title, path, entry_name)
VALUES (?, ?, ?, ?, ?);

-- name: insertFile
INSERT INTO rom_files (rom_id, relative_path, filename, bytes, modified_at)
VALUES (?, ?, ?, ?, ?);

-- name: deleteContents
DELETE FROM rom_contents WHERE file_id = ?;

-- name: updateFile
UPDATE rom_files SET bytes = ?, modified_at = ?, inspection_status = 'pending'
WHERE id = ?;

-- name: findFile
SELECT id, rom_id AS romId, relative_path AS relativePath, filename, bytes,
  modified_at AS modifiedAt, inspection_status AS inspectionStatus
FROM rom_files
WHERE rom_id = ? AND relative_path = ? AND filename = ?;

-- name: relocateRom
UPDATE roms SET path = ?, entry_name = ? WHERE id = ?;

-- name: relocateFile
UPDATE rom_files SET relative_path = ?, filename = ?, bytes = ?, modified_at = ?,
  inspection_status = 'pending'
WHERE id = ?;

-- name: removeRom
DELETE FROM roms WHERE id = ?;

-- name: deleteUnusedGames
DELETE FROM games WHERE NOT EXISTS (SELECT 1 FROM roms WHERE roms.game_id = games.id);

-- name: deleteUnusedCompanies
DELETE FROM companies
WHERE NOT EXISTS (SELECT 1 FROM rom_developers WHERE rom_developers.company_id = companies.id)
  AND NOT EXISTS (SELECT 1 FROM rom_publishers WHERE rom_publishers.company_id = companies.id);

-- name: assignSystem
UPDATE roms SET system_id = ? WHERE id = ?;

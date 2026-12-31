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

-- name: entryPointsForRom
SELECT id, rom_id AS romId, relative_path AS relativePath, label
FROM rom_entry_points WHERE rom_id = ? ORDER BY id;

-- name: disksForRom
SELECT id, rom_id AS romId, relative_path AS relativePath, number, side, label,
  launch_order AS "order"
FROM rom_disks WHERE rom_id = ? ORDER BY launch_order IS NULL, launch_order, id;

-- name: insertEntryPoint
INSERT INTO rom_entry_points (rom_id, relative_path, label) VALUES (?, ?, ?)
ON CONFLICT (rom_id, relative_path) DO NOTHING;

-- name: insertDisk
INSERT INTO rom_disks (rom_id, relative_path, number, side, label, launch_order)
VALUES (?, ?, ?, ?, ?, ?);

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

-- name: assignSystem
UPDATE roms SET system_id = ? WHERE id = ?;

-- name: setDescriptorEvidence
UPDATE roms SET descriptor_known = ? WHERE id = ?;

-- name: findRom
SELECT id, game_id AS gameId, system_id AS systemId, title, version, path
FROM roms
WHERE id = ?;

-- name: listForSystem
SELECT id, game_id AS gameId, system_id AS systemId, title, version, path
FROM roms
WHERE system_id = ? ORDER BY id;

-- name: insertRom
INSERT INTO roms (id, system_id, title, path)
VALUES (?, ?, ?, ?);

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

-- name: removeRom
DELETE FROM roms WHERE id = ?;

-- name: deleteUnusedGames
DELETE FROM games WHERE NOT EXISTS (SELECT 1 FROM roms WHERE roms.game_id = games.id);

-- name: assignSystem
UPDATE roms SET system_id = ? WHERE id = ?;

-- name: deleteEntryPoints
DELETE FROM rom_entry_points WHERE rom_id = ?;

-- name: deleteDisks
DELETE FROM rom_disks WHERE rom_id = ?;

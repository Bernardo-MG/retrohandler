-- name: findForRom
SELECT id, rom_id AS romId, dat_id AS datId, dat_game_id AS datGameId
FROM rom_validations WHERE rom_id = ? ORDER BY dat_id, dat_game_id;

-- name: findForDat
SELECT id, rom_id AS romId, dat_id AS datId, dat_game_id AS datGameId
FROM rom_validations WHERE dat_id = ? ORDER BY rom_id, dat_game_id;

-- name: requireCompatible
SELECT r.id FROM roms r JOIN dat_sets d ON d.system_id = r.system_id
WHERE r.id = ? AND d.id = ?;

-- name: insert
INSERT INTO rom_validations (rom_id, dat_id, dat_game_id) VALUES (?, ?, ?) RETURNING id;

-- name: deleteForRomAndDat
DELETE FROM rom_validations WHERE rom_id = ? AND dat_id = ?;

-- name: deleteForDat
DELETE FROM rom_validations WHERE dat_id = ?;

-- name: deleteForRom
DELETE FROM rom_validations WHERE rom_id = ?;

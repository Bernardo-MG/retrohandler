-- name: existingRows
SELECT r.id, r.name, r.folder, r.filename, r.bytes
FROM rom_files r
JOIN rom_sources c ON c.id = r.source_id
WHERE c.root_path = ?;

-- name: upsertRom
INSERT INTO rom_files (source_id, folder, filename, id, name, bytes)
VALUES ((SELECT id FROM rom_sources WHERE root_path = ?), ?, ?, ?, ?, ?)
ON CONFLICT (source_id, folder, filename) DO UPDATE SET
  name = excluded.name,
  bytes = excluded.bytes;

-- name: deleteIdentification
DELETE FROM rom_identifications WHERE rom_id = ?;

-- name: deleteRom
DELETE FROM rom_files WHERE id = ?;

-- name: findTarget
SELECT id AS romId, name FROM rom_files WHERE id = ?;

-- name: exists
SELECT 1 AS found FROM rom_files WHERE id = ?;

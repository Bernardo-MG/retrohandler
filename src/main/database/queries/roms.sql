-- name: existingRows
SELECT r.id, r.name, r.system, r.system_id, r.folder, r.filename, r.bytes
FROM rom_files r
JOIN collections c ON c.id = r.collection_id
WHERE c.root_path = ?;

-- name: upsertRom
INSERT INTO rom_files (collection_id, folder, filename, id, name, system, system_id, bytes)
VALUES ((SELECT id FROM collections WHERE root_path = ?), ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (collection_id, folder, filename) DO UPDATE SET
  name = excluded.name,
  system = excluded.system,
  system_id = excluded.system_id,
  bytes = excluded.bytes;

-- name: deleteRom
DELETE FROM rom_files WHERE id = ?;

-- name: findTarget
SELECT id AS romId, name FROM rom_files WHERE id = ?;

-- name: exists
SELECT 1 AS found FROM rom_files WHERE id = ?;

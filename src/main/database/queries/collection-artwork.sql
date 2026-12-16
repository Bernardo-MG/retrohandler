-- name: list
SELECT type, filename FROM rom_artworks WHERE rom_id = ? ORDER BY type;

-- name: assign
INSERT INTO rom_artworks (rom_id, type, filename) VALUES (?, ?, ?)
ON CONFLICT (rom_id, type) DO UPDATE SET filename = excluded.filename
WHERE rom_artworks.filename <> excluded.filename;

-- name: fillMissing
INSERT INTO rom_artworks (rom_id, type, filename) VALUES (?, ?, ?)
ON CONFLICT (rom_id, type) DO NOTHING;

-- name: remove
DELETE FROM rom_artworks WHERE rom_id = ? AND type = ?;

-- name: referencedFilenames
SELECT DISTINCT filename FROM rom_artworks;

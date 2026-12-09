-- name: insertDatSet
INSERT INTO dat_sets (name)
VALUES (?)
ON CONFLICT (name) DO NOTHING;

-- name: findDatSet
SELECT id
FROM dat_sets
WHERE name = ?;

-- name: deleteDatEntries
DELETE FROM dat_entries
WHERE dat_id = ?;

-- name: insertDatEntry
INSERT INTO dat_entries (dat_id, game, filename, bytes, crc32, md5, sha1)
VALUES (?, ?, ?, ?, ?, ?, ?);

-- name: entriesForIdentification
SELECT c.root_path AS source, c.system_id AS sourceSystemId, r.id, r.name,
  COALESCE(m.system_override_id, c.system_id) AS systemId, r.folder, r.filename, r.bytes
FROM rom_files r
JOIN rom_sources c ON c.id = r.source_id
LEFT JOIN rom_metadata m ON m.rom_id = r.id
WHERE COALESCE(m.system_override_id, c.system_id) = ?
ORDER BY c.root_path, r.folder, r.filename, r.id;

-- name: cachedFingerprint
SELECT bytes, modified_ms AS modifiedMs, crc32, md5, sha1
FROM rom_identifications
WHERE rom_id = ?
  AND bytes = ?
  AND modified_ms = ?
  AND sha1 IS NOT NULL;

-- name: matchFingerprint
SELECT
  d.game,
  s.name AS datName,
  CASE
    WHEN d.sha1 = ? THEN 'sha1'
    WHEN d.md5 = ? THEN 'md5'
    ELSE 'crc'
  END AS evidence
FROM dat_entries d
JOIN dat_sets s ON s.id = d.dat_id
WHERE d.bytes = ?
  AND (d.sha1 = ? OR d.md5 = ? OR d.crc32 = ?)
ORDER BY s.name COLLATE BINARY;

-- name: saveIdentification
INSERT INTO rom_identifications (
  rom_id, status, title, dat_name,
  bytes, modified_ms, crc32, md5, sha1
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (rom_id) DO UPDATE SET
  status = excluded.status,
  title = excluded.title,
  dat_name = excluded.dat_name,
  bytes = excluded.bytes,
  modified_ms = excluded.modified_ms,
  crc32 = excluded.crc32,
  md5 = excluded.md5,
  sha1 = excluded.sha1;

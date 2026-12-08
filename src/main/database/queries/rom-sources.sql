-- name: upsertRomSource
INSERT INTO rom_sources (root_path, system_id, system, scanned_at, ignored, warnings_json)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (root_path) DO UPDATE SET
  system = excluded.system,
  scanned_at = excluded.scanned_at,
  ignored = excluded.ignored,
  warnings_json = excluded.warnings_json
WHERE rom_sources.system_id = excluded.system_id;

-- name: listRomSources
SELECT
  c.root_path AS rootPath,
  c.system_id AS systemId,
  c.system,
  COALESCE(c.label, '') AS label,
  c.scanned_at AS scannedAt,
  c.ignored,
  (
    SELECT COUNT(*)
    FROM rom_files r
    WHERE r.source_id = c.id
  ) AS gameCount,
  c.warnings_json AS warningsJson
FROM rom_sources c
ORDER BY c.system COLLATE NOCASE, c.root_path ASC;

-- name: renameRomSource
UPDATE rom_sources
SET label = ?
WHERE root_path = ?;

-- name: removeRomSource
DELETE FROM rom_sources
WHERE root_path = ?;

-- name: countGames
SELECT COUNT(*) AS total
FROM rom_files r
JOIN rom_sources c ON c.id = r.source_id
LEFT JOIN rom_metadata m
  ON m.rom_id = r.id
{{where}};

-- name: pageGames
SELECT
  c.root_path AS source,
  c.system_id AS sourceSystemId,
  r.id,
  r.name,
  COALESCE(m.system_override_id, c.system_id) AS systemId,
  r.folder,
  r.filename,
  r.bytes,
  i.status AS identificationStatus,
  i.title AS identifiedTitle,
  i.dat_name AS datName,
  m.title AS metadataTitle,
  m.description AS metadataDescription,
  m.released AS metadataReleased,
  m.developer AS metadataDeveloper,
  m.publisher AS metadataPublisher,
  m.genre AS metadataGenre,
  m.provider AS metadataProvider,
  m.provider_id AS metadataProviderId,
  m.provider_slug AS metadataProviderSlug,
  m.artwork_id AS metadataArtworkId,
  m.system_override_id AS metadataSystemOverride
FROM rom_files r
JOIN rom_sources c ON c.id = r.source_id
LEFT JOIN rom_identifications i
  ON i.rom_id = r.id
LEFT JOIN rom_metadata m
  ON m.rom_id = r.id
{{where}}
ORDER BY {{order}} {{direction}}, c.root_path ASC, r.folder ASC, r.filename ASC, r.id ASC
LIMIT ? OFFSET ?;

-- name: listSystems
WITH counts AS (
  SELECT COALESCE(m.system_override_id, c.system_id) AS systemId, COUNT(*) AS count
  FROM rom_files r
  JOIN rom_sources c ON c.id = r.source_id
  LEFT JOIN rom_metadata m ON m.rom_id = r.id
  GROUP BY COALESCE(m.system_override_id, c.system_id)
), systems AS (
  SELECT system_id AS systemId FROM rom_sources
  UNION
  SELECT systemId FROM counts
)
SELECT systems.systemId, COALESCE(counts.count, 0) AS count
FROM systems
LEFT JOIN counts ON counts.systemId = systems.systemId
ORDER BY systems.systemId COLLATE NOCASE;

-- name: bulkTargets
SELECT r.id AS romId, r.name
FROM rom_files r
JOIN rom_sources c ON c.id = r.source_id
LEFT JOIN rom_metadata m
  ON m.rom_id = r.id
{{where}}
ORDER BY c.root_path, r.folder, r.filename, r.id
LIMIT 250001;

-- name: filterSystem
COALESCE(m.system_override_id, c.system_id) = ?

-- name: filterSearch
(r.name LIKE ? ESCAPE '!' OR r.filename LIKE ? ESCAPE '!' OR r.folder LIKE ? ESCAPE '!')

-- name: filterPending
NOT EXISTS (
  SELECT 1
  FROM rom_identifications x
  WHERE x.rom_id = r.id
)

-- name: filterStatus
EXISTS (
  SELECT 1
  FROM rom_identifications x
  WHERE x.rom_id = r.id
    AND x.status = ?
)

-- name: sortName
r.name COLLATE NOCASE

-- name: sortSystem
COALESCE(m.system_override_id, c.system_id) COLLATE NOCASE

-- name: sortBytes
r.bytes

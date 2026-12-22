-- name: findMetadata
SELECT r.id AS romId, r.system_id AS systemId, r.entry_name AS entryName,
  r.title, r.version, m.description, m.release_date AS releaseDate, m.max_players AS maxPlayers
FROM roms r
LEFT JOIN rom_metadata m ON m.rom_id = r.id
WHERE r.id = ?;

-- name: listRomIds
SELECT id FROM roms
WHERE (? IS NULL OR system_id = ?)
ORDER BY id;

-- name: updateRom
UPDATE roms SET title = ?, version = ? WHERE id = ?;

-- name: saveMetadata
INSERT INTO rom_metadata (rom_id, description, release_date, max_players)
VALUES (?, ?, ?, ?)
ON CONFLICT (rom_id) DO UPDATE SET
  description = excluded.description,
  release_date = excluded.release_date,
  max_players = excluded.max_players;

-- name: deleteMetadata
DELETE FROM rom_metadata WHERE rom_id = ?;

-- name: listGenres
SELECT code, name FROM genres ORDER BY code;

-- name: listRegions
SELECT code, name FROM regions ORDER BY code;

-- name: listLanguages
SELECT code, name FROM languages ORDER BY code;

-- name: romGenres
SELECT genre_code AS code FROM rom_genres WHERE rom_id = ? ORDER BY genre_code;

-- name: romRegions
SELECT region_code AS code FROM rom_regions WHERE rom_id = ? ORDER BY region_code;

-- name: romLanguages
SELECT language_code AS code FROM rom_languages WHERE rom_id = ? ORDER BY language_code;

-- name: clearGenres
DELETE FROM rom_genres WHERE rom_id = ?;

-- name: clearRegions
DELETE FROM rom_regions WHERE rom_id = ?;

-- name: clearLanguages
DELETE FROM rom_languages WHERE rom_id = ?;

-- name: addGenre
INSERT INTO rom_genres (rom_id, genre_code) VALUES (?, ?);

-- name: addRegion
INSERT INTO rom_regions (rom_id, region_code) VALUES (?, ?);

-- name: addLanguage
INSERT INTO rom_languages (rom_id, language_code) VALUES (?, ?);

-- name: listCompanies
SELECT id, name FROM companies ORDER BY id;

-- name: insertCompany
INSERT INTO companies (name) VALUES (?) RETURNING id;

-- name: romDevelopers
SELECT c.id, c.name FROM companies c
JOIN rom_developers a ON a.company_id = c.id
WHERE a.rom_id = ? ORDER BY c.name COLLATE NOCASE, c.id;

-- name: romPublishers
SELECT c.id, c.name FROM companies c
JOIN rom_publishers a ON a.company_id = c.id
WHERE a.rom_id = ? ORDER BY c.name COLLATE NOCASE, c.id;

-- name: clearDevelopers
DELETE FROM rom_developers WHERE rom_id = ?;

-- name: clearPublishers
DELETE FROM rom_publishers WHERE rom_id = ?;

-- name: addDeveloper
INSERT INTO rom_developers (rom_id, company_id) VALUES (?, ?);

-- name: addPublisher
INSERT INTO rom_publishers (rom_id, company_id) VALUES (?, ?);

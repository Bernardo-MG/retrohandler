-- name: listCompanies
SELECT id, name FROM companies ORDER BY id;

-- name: insertCompany
INSERT INTO companies (name) VALUES (?) RETURNING id;

-- name: deleteUnusedCompanies
DELETE FROM companies
WHERE NOT EXISTS (SELECT 1 FROM rom_developers WHERE rom_developers.company_id = companies.id)
  AND NOT EXISTS (SELECT 1 FROM rom_publishers WHERE rom_publishers.company_id = companies.id);

-- name: insertGame
INSERT INTO games (title) VALUES (?) RETURNING id;

-- name: renameGame
UPDATE games SET title = ? WHERE id = ?;

-- name: assignGame
UPDATE roms SET game_id = ? WHERE id = ?;

-- name: removeGame
DELETE FROM games WHERE id = ?;

-- name: findGame
SELECT id, title FROM games WHERE id = ?;

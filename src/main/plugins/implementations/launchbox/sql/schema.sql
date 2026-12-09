-- name: create
CREATE TABLE games (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  platform TEXT NOT NULL,
  released TEXT NOT NULL,
  description TEXT NOT NULL,
  developer TEXT NOT NULL,
  publisher TEXT NOT NULL,
  genre TEXT NOT NULL,
  normalized_title TEXT NOT NULL,
  normalized_platform TEXT NOT NULL
);

CREATE INDEX games_lookup ON games (normalized_title COLLATE NOCASE);

CREATE TABLE refresh_info (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  count INTEGER NOT NULL CHECK (count > 0),
  url TEXT,
  etag TEXT,
  last_modified TEXT,
  CHECK ((url IS NULL AND etag IS NULL AND last_modified IS NULL) OR
    (url IS NOT NULL AND (etag IS NOT NULL OR last_modified IS NOT NULL)))
);

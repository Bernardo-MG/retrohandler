-- name: create
-- Initial v1 library schema.

-- Reference catalogues.

CREATE TABLE companies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) > 0)
) STRICT;

CREATE TABLE genres (
  code TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE languages (
  code TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE regions (
  code TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

-- Library and physical files.

CREATE TABLE games (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0)
) STRICT;

CREATE TABLE roms (
  id TEXT NOT NULL PRIMARY KEY,
  game_id INTEGER REFERENCES games (id) ON DELETE SET NULL,
  system_id TEXT NOT NULL CHECK (length(trim(system_id)) > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  version TEXT,
  path TEXT NOT NULL CHECK (length(path) > 0),
  entry_name TEXT NOT NULL CHECK (length(entry_name) > 0),
  descriptor_known INTEGER CHECK (descriptor_known IN (0, 1)),

  UNIQUE (path, entry_name)
) STRICT;

CREATE TABLE rom_files (
  id INTEGER PRIMARY KEY,
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  relative_path TEXT NOT NULL CHECK (length(relative_path) > 0),
  filename TEXT NOT NULL CHECK (length(filename) > 0),
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  modified_at REAL,
  inspection_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (inspection_status IN ('pending', 'inspected', 'unsupported', 'error')),

  UNIQUE (rom_id, relative_path, filename)
) STRICT;

CREATE TABLE rom_contents (
  id INTEGER PRIMARY KEY,
  file_id INTEGER NOT NULL REFERENCES rom_files (id) ON DELETE CASCADE,
  entry_path TEXT CHECK (entry_path IS NULL OR length(entry_path) > 0),
  bytes INTEGER NOT NULL CHECK (bytes >= 0)
) STRICT;

CREATE TABLE rom_fingerprints (
  content_id INTEGER NOT NULL REFERENCES rom_contents (id) ON DELETE CASCADE,
  algorithm TEXT NOT NULL CHECK (length(trim(algorithm)) > 0),
  hash TEXT NOT NULL CHECK (length(hash) > 0 AND hash NOT GLOB '*[^0-9a-f]*'),

  PRIMARY KEY (content_id, algorithm)
) STRICT;

-- ROM metadata and associations.

CREATE TABLE rom_metadata (
  rom_id TEXT NOT NULL PRIMARY KEY REFERENCES roms (id) ON DELETE CASCADE,
  description TEXT,
  release_date TEXT,
  max_players INTEGER CHECK (max_players > 0)
) STRICT;

CREATE TABLE rom_artworks (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (length(trim(type)) > 0),
  filename TEXT NOT NULL CHECK (length(filename) > 0),

  PRIMARY KEY (rom_id, type)
) STRICT;

CREATE TABLE rom_developers (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,

  PRIMARY KEY (rom_id, company_id)
) STRICT;

CREATE TABLE rom_genres (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  genre_code TEXT NOT NULL REFERENCES genres (code) ON DELETE RESTRICT,

  PRIMARY KEY (rom_id, genre_code)
) STRICT;

CREATE TABLE rom_languages (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  language_code TEXT NOT NULL REFERENCES languages (code) ON DELETE RESTRICT,

  PRIMARY KEY (rom_id, language_code)
) STRICT;

CREATE TABLE rom_publishers (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,

  PRIMARY KEY (rom_id, company_id)
) STRICT;

CREATE TABLE rom_regions (
  rom_id TEXT NOT NULL REFERENCES roms (id) ON DELETE CASCADE,
  region_code TEXT NOT NULL REFERENCES regions (code) ON DELETE RESTRICT,

  PRIMARY KEY (rom_id, region_code)
) STRICT;

-- DAT catalogues and matches.

CREATE TABLE dat_sets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  system_id TEXT NOT NULL CHECK (length(trim(system_id)) > 0),
  UNIQUE (system_id, name)
) STRICT;

CREATE TABLE dat_games (
  id INTEGER PRIMARY KEY,
  dat_id INTEGER NOT NULL REFERENCES dat_sets (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  parent_id INTEGER CHECK (parent_id IS NULL OR parent_id <> id),

  UNIQUE (dat_id, name),
  UNIQUE (dat_id, id),
  FOREIGN KEY (dat_id, parent_id) REFERENCES dat_games (dat_id, id)
    DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE dat_entries (
  id INTEGER PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES dat_games (id) ON DELETE CASCADE,
  filename TEXT NOT NULL CHECK (length(filename) > 0),

  UNIQUE (game_id, filename)
) STRICT;

CREATE TABLE dat_fingerprints (
  dat_entry_id INTEGER NOT NULL REFERENCES dat_entries (id) ON DELETE CASCADE,
  algorithm TEXT NOT NULL CHECK (length(trim(algorithm)) > 0),
  hash TEXT NOT NULL CHECK (length(hash) > 0 AND hash NOT GLOB '*[^0-9a-f]*'),

  PRIMARY KEY (dat_entry_id, algorithm)
) STRICT;

CREATE TABLE rom_dat_matches (
  content_id INTEGER NOT NULL REFERENCES rom_contents (id) ON DELETE CASCADE,
  dat_entry_id INTEGER NOT NULL REFERENCES dat_entries (id) ON DELETE CASCADE,

  PRIMARY KEY (content_id, dat_entry_id)
) STRICT;

-- Indexes.

CREATE INDEX dat_fingerprints_lookup ON dat_fingerprints (algorithm, hash);

CREATE INDEX dat_games_parent ON dat_games (dat_id, parent_id);

CREATE INDEX rom_contents_file ON rom_contents (file_id);

CREATE UNIQUE INDEX rom_contents_archive ON rom_contents (file_id, entry_path) WHERE entry_path IS NOT NULL;

CREATE UNIQUE INDEX rom_contents_raw ON rom_contents (file_id) WHERE entry_path IS NULL;

CREATE INDEX rom_dat_matches_entry ON rom_dat_matches (dat_entry_id);

CREATE INDEX rom_developers_company ON rom_developers (company_id);

CREATE INDEX rom_fingerprints_lookup ON rom_fingerprints (algorithm, hash);

CREATE INDEX rom_genres_genre ON rom_genres (genre_code);

CREATE INDEX rom_languages_language ON rom_languages (language_code);

CREATE INDEX rom_publishers_company ON rom_publishers (company_id);

CREATE INDEX rom_regions_region ON rom_regions (region_code);

CREATE INDEX roms_game ON roms (game_id);

CREATE INDEX roms_system_title ON roms (system_id, title COLLATE NOCASE);

-- Application invariants: validate canonical filesystem paths and exclusive file ownership,
-- normalize optional strings and company names, validate digest lengths and algorithm IDs,
-- validate artwork filenames, release date precision, DAT parent cycles, archive entry identity,
-- invalidate fingerprints and matches atomically, prune empty games and unused companies.

-- Application-controlled reference catalogues for the initial release.

INSERT INTO genres (code, name) VALUES
  ('action', 'Action'),
  ('adventure', 'Adventure'),
  ('arcade', 'Arcade'),
  ('beat-em-up', 'Beat ''em up'),
  ('board-game', 'Board game'),
  ('card-game', 'Card game'),
  ('casino', 'Casino'),
  ('educational', 'Educational'),
  ('fighting', 'Fighting'),
  ('horror', 'Horror'),
  ('music', 'Music and rhythm'),
  ('party', 'Party'),
  ('pinball', 'Pinball'),
  ('platform', 'Platform'),
  ('puzzle', 'Puzzle'),
  ('racing', 'Racing'),
  ('rpg', 'Role-playing'),
  ('sandbox', 'Sandbox'),
  ('shooter', 'Shooter'),
  ('simulation', 'Simulation'),
  ('sports', 'Sports'),
  ('stealth', 'Stealth'),
  ('strategy', 'Strategy'),
  ('trivia', 'Trivia'),
  ('visual-novel', 'Visual novel');

INSERT INTO languages (code, name) VALUES
  ('aa', 'Afar'),
  ('ab', 'Abkhazian'),
  ('ae', 'Avestan'),
  ('af', 'Afrikaans'),
  ('ak', 'Akan'),
  ('am', 'Amharic'),
  ('an', 'Aragonese'),
  ('ar', 'Arabic'),
  ('as', 'Assamese'),
  ('av', 'Avaric'),
  ('ay', 'Aymara'),
  ('az', 'Azerbaijani'),
  ('ba', 'Bashkir'),
  ('be', 'Belarusian'),
  ('bg', 'Bulgarian'),
  ('bi', 'Bislama'),
  ('bm', 'Bambara'),
  ('bn', 'Bengali'),
  ('bo', 'Tibetan'),
  ('br', 'Breton'),
  ('bs', 'Bosnian'),
  ('ca', 'Catalan'),
  ('ce', 'Chechen'),
  ('ch', 'Chamorro'),
  ('co', 'Corsican'),
  ('cr', 'Cree'),
  ('cs', 'Czech'),
  ('cu', 'Church Slavic'),
  ('cv', 'Chuvash'),
  ('cy', 'Welsh'),
  ('da', 'Danish'),
  ('de', 'German'),
  ('dv', 'Divehi'),
  ('dz', 'Dzongkha'),
  ('ee', 'Ewe'),
  ('el', 'Greek'),
  ('en', 'English'),
  ('eo', 'Esperanto'),
  ('es', 'Spanish'),
  ('et', 'Estonian'),
  ('eu', 'Basque'),
  ('fa', 'Persian'),
  ('ff', 'Fulah'),
  ('fi', 'Finnish'),
  ('fj', 'Fijian'),
  ('fo', 'Faroese'),
  ('fr', 'French'),
  ('fy', 'Western Frisian'),
  ('ga', 'Irish'),
  ('gd', 'Gaelic'),
  ('gl', 'Galician'),
  ('gn', 'Guarani'),
  ('gu', 'Gujarati'),
  ('gv', 'Manx'),
  ('ha', 'Hausa'),
  ('he', 'Hebrew'),
  ('hi', 'Hindi'),
  ('ho', 'Hiri Motu'),
  ('hr', 'Croatian'),
  ('ht', 'Haitian'),
  ('hu', 'Hungarian'),
  ('hy', 'Armenian'),
  ('hz', 'Herero'),
  ('ia', 'Interlingua (International Auxiliary Language Association)'),
  ('id', 'Indonesian'),
  ('ie', 'Interlingue'),
  ('ig', 'Igbo'),
  ('ii', 'Sichuan Yi'),
  ('ik', 'Inupiaq'),
  ('io', 'Ido'),
  ('is', 'Icelandic'),
  ('it', 'Italian'),
  ('iu', 'Inuktitut'),
  ('ja', 'Japanese'),
  ('jv', 'Javanese'),
  ('ka', 'Georgian'),
  ('kg', 'Kongo'),
  ('ki', 'Kikuyu'),
  ('kj', 'Kuanyama'),
  ('kk', 'Kazakh'),
  ('kl', 'Kalaallisut'),
  ('km', 'Central Khmer'),
  ('kn', 'Kannada'),
  ('ko', 'Korean'),
  ('kr', 'Kanuri'),
  ('ks', 'Kashmiri'),
  ('ku', 'Kurdish'),
  ('kv', 'Komi'),
  ('kw', 'Cornish'),
  ('ky', 'Kirghiz'),
  ('la', 'Latin'),
  ('lb', 'Luxembourgish'),
  ('lg', 'Ganda'),
  ('li', 'Limburgan'),
  ('ln', 'Lingala'),
  ('lo', 'Lao'),
  ('lt', 'Lithuanian'),
  ('lu', 'Luba-Katanga'),
  ('lv', 'Latvian'),
  ('mg', 'Malagasy'),
  ('mh', 'Marshallese'),
  ('mi', 'Maori'),
  ('mk', 'Macedonian'),
  ('ml', 'Malayalam'),
  ('mn', 'Mongolian'),
  ('mr', 'Marathi'),
  ('ms', 'Malay'),
  ('mt', 'Maltese'),
  ('my', 'Burmese'),
  ('na', 'Nauru'),
  ('nb', 'Bokmål, Norwegian'),
  ('nd', 'Ndebele, North'),
  ('ne', 'Nepali'),
  ('ng', 'Ndonga'),
  ('nl', 'Dutch'),
  ('nn', 'Norwegian Nynorsk'),
  ('no', 'Norwegian'),
  ('nr', 'Ndebele, South'),
  ('nv', 'Navajo'),
  ('ny', 'Chichewa'),
  ('oc', 'Occitan (post 1500)'),
  ('oj', 'Ojibwa'),
  ('om', 'Oromo'),
  ('or', 'Oriya'),
  ('os', 'Ossetian'),
  ('pa', 'Panjabi'),
  ('pi', 'Pali'),
  ('pl', 'Polish'),
  ('ps', 'Pushto'),
  ('pt', 'Portuguese'),
  ('qu', 'Quechua'),
  ('rm', 'Romansh'),
  ('rn', 'Rundi'),
  ('ro', 'Romanian'),
  ('ru', 'Russian'),
  ('rw', 'Kinyarwanda'),
  ('sa', 'Sanskrit'),
  ('sc', 'Sardinian'),
  ('sd', 'Sindhi'),
  ('se', 'Northern Sami'),
  ('sg', 'Sango'),
  ('si', 'Sinhala'),
  ('sk', 'Slovak'),
  ('sl', 'Slovenian'),
  ('sm', 'Samoan'),
  ('sn', 'Shona'),
  ('so', 'Somali'),
  ('sq', 'Albanian'),
  ('sr', 'Serbian'),
  ('ss', 'Swati'),
  ('st', 'Sotho, Southern'),
  ('su', 'Sundanese'),
  ('sv', 'Swedish'),
  ('sw', 'Swahili'),
  ('ta', 'Tamil'),
  ('te', 'Telugu'),
  ('tg', 'Tajik'),
  ('th', 'Thai'),
  ('ti', 'Tigrinya'),
  ('tk', 'Turkmen'),
  ('tl', 'Tagalog'),
  ('tn', 'Tswana'),
  ('to', 'Tonga (Tonga Islands)'),
  ('tr', 'Turkish'),
  ('ts', 'Tsonga'),
  ('tt', 'Tatar'),
  ('tw', 'Twi'),
  ('ty', 'Tahitian'),
  ('ug', 'Uighur'),
  ('uk', 'Ukrainian'),
  ('ur', 'Urdu'),
  ('uz', 'Uzbek'),
  ('ve', 'Venda'),
  ('vi', 'Vietnamese'),
  ('vo', 'Volapük'),
  ('wa', 'Walloon'),
  ('wo', 'Wolof'),
  ('xh', 'Xhosa'),
  ('yi', 'Yiddish'),
  ('yo', 'Yoruba'),
  ('za', 'Zhuang'),
  ('zh', 'Chinese'),
  ('zu', 'Zulu');

INSERT INTO regions (code, name) VALUES
  ('AE', 'United Arab Emirates'),
  ('AR', 'Argentina'),
  ('ASIA', 'Asia'),
  ('AT', 'Austria'),
  ('AU', 'Australia'),
  ('BE', 'Belgium'),
  ('BR', 'Brazil'),
  ('CA', 'Canada'),
  ('CH', 'Switzerland'),
  ('CL', 'Chile'),
  ('CN', 'China'),
  ('CO', 'Colombia'),
  ('CZ', 'Czechia'),
  ('DE', 'Germany'),
  ('DK', 'Denmark'),
  ('ES', 'Spain'),
  ('EU', 'Europe'),
  ('FI', 'Finland'),
  ('FR', 'France'),
  ('GB', 'UK'),
  ('GR', 'Greece'),
  ('HK', 'Hong Kong'),
  ('HU', 'Hungary'),
  ('ID', 'Indonesia'),
  ('IL', 'Israel'),
  ('IN', 'India'),
  ('IT', 'Italy'),
  ('JP', 'Japan'),
  ('KR', 'Korea'),
  ('LATAM', 'Latin America'),
  ('MX', 'Mexico'),
  ('MY', 'Malaysia'),
  ('NL', 'Netherlands'),
  ('NO', 'Norway'),
  ('NZ', 'New Zealand'),
  ('PE', 'Peru'),
  ('PH', 'Philippines'),
  ('PL', 'Poland'),
  ('PT', 'Portugal'),
  ('RO', 'Romania'),
  ('RU', 'Russia'),
  ('SA', 'Saudi Arabia'),
  ('SCANDINAVIA', 'Scandinavia'),
  ('SE', 'Sweden'),
  ('SG', 'Singapore'),
  ('TH', 'Thailand'),
  ('TR', 'Turkey'),
  ('TW', 'Taiwan'),
  ('UA', 'Ukraine'),
  ('US', 'USA'),
  ('VN', 'Vietnam'),
  ('WORLD', 'World'),
  ('ZA', 'South Africa');

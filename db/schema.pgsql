-- The whole database. Every statement is safe to run again: npm run db:migrate

CREATE TABLE IF NOT EXISTS songs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title            text NOT NULL CHECK (title <> ''),
  artist           text,
  -- ChordPro subset. Chords are the shapes played at the stored capo.
  body             text NOT NULL,
  -- The key of those shapes, not the sounding key.
  original_key     text NOT NULL CHECK (original_key ~ '^[A-G][#b]?m?$'),
  capo             smallint NOT NULL DEFAULT 0 CHECK (capo BETWEEN 0 AND 11),
  time_signature   text,
  tempo_bpm        smallint CHECK (tempo_bpm BETWEEN 20 AND 300),
  tags             text[] NOT NULL DEFAULT '{}',
  source_url       text,
  copyright_status text NOT NULL DEFAULT 'unknown'
                   CHECK (copyright_status IN ('public_domain', 'copyrighted', 'own', 'unknown')),
  notes            text NOT NULL DEFAULT '',
  -- How the song was last played. Never part of the song itself.
  play_transpose   smallint NOT NULL DEFAULT 0 CHECK (play_transpose BETWEEN 0 AND 11),
  play_capo        smallint NOT NULL CHECK (play_capo BETWEEN 0 AND 11),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
-- Added later, so a database from before them gets them too.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS play_simplify boolean NOT NULL DEFAULT false;
-- Null plays at the song's own tempo.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS play_tempo smallint CHECK (play_tempo BETWEEN 20 AND 300);
-- How it is played, in the person's words: "Slow waltz, fingerpicked".
ALTER TABLE songs ADD COLUMN IF NOT EXISTS style text;
-- The song on YouTube. Null looks for it there.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS youtube_url text;
-- The strings, thickest first. The same rule as TUNING_PATTERN in src/lib/chords.ts.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS tuning text NOT NULL DEFAULT 'E A D G B E'
  CHECK (tuning ~ '^[A-G][#b]?( [A-G][#b]?){5}$');
-- When the song was starred. Null: it has no star. A star is no edit: updated_at stays.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS starred_at timestamptz;
CREATE INDEX IF NOT EXISTS songs_title_idx ON songs (lower(title));

-- Named, ordered lists for lessons and for playing.
CREATE TABLE IF NOT EXISTS lists (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (name <> ''),
  note       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- A song in a list, with how it is played there. The songs row keeps its own play settings.
CREATE TABLE IF NOT EXISTS list_songs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id        uuid NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  song_id        uuid NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
  -- Only the order counts: taking a song out leaves a gap.
  position       integer NOT NULL,
  play_transpose smallint NOT NULL CHECK (play_transpose BETWEEN 0 AND 11),
  play_capo      smallint NOT NULL CHECK (play_capo BETWEEN 0 AND 11),
  play_simplify  boolean NOT NULL,
  play_tempo     smallint CHECK (play_tempo BETWEEN 20 AND 300),
  UNIQUE (list_id, song_id),
  -- Deferrable, so one statement can renumber a whole list.
  UNIQUE (list_id, position) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX IF NOT EXISTS list_songs_song_idx ON list_songs (song_id);

-- Wrong PINs in the current hour, from every address together (src/lib/auth.ts). One row.
CREATE TABLE IF NOT EXISTS sign_in_tries (
  id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  started_at timestamptz NOT NULL DEFAULT now(),
  tries      integer NOT NULL
);

-- Better Auth 1.7.32, from its compileMigrations(). Column names are its own.
CREATE TABLE IF NOT EXISTS "user" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name"          text NOT NULL,
  "email"         text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL,
  "image"         text,
  "createdAt"     timestamptz NOT NULL DEFAULT now(),
  "updatedAt"     timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS "session" (
  "id"        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "expiresAt" timestamptz NOT NULL,
  "token"     text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId"    uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS "account" (
  "id"                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "accountId"             text NOT NULL,
  "providerId"            text NOT NULL,
  "userId"                uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope"                 text,
  "password"              text,
  "createdAt"             timestamptz NOT NULL DEFAULT now(),
  "updatedAt"             timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "verification" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "identifier" text NOT NULL,
  "value"      text NOT NULL,
  "expiresAt"  timestamptz NOT NULL,
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  "updatedAt"  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS "rateLimit" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "key"         text NOT NULL UNIQUE,
  "count"       integer NOT NULL,
  "lastRequest" bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" ("userId");
CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" ("userId");
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");

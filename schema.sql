-- Marmalade: The Global Cat Bowl
-- Cloudflare D1 Schema (SQLite)

CREATE TABLE IF NOT EXISTS country_stats (
  country TEXT PRIMARY KEY,
  feeds INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS online_sessions (
  session_id TEXT PRIMARY KEY,
  country TEXT NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_online_sessions_last_seen
  ON online_sessions (last_seen);

CREATE INDEX IF NOT EXISTS idx_online_sessions_country
  ON online_sessions (country, last_seen);

CREATE TABLE IF NOT EXISTS recent_feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  country TEXT NOT NULL,
  treat TEXT NOT NULL,
  count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recent_feeds_created_at
  ON recent_feeds (created_at DESC);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

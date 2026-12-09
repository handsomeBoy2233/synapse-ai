const VALID_TREATS = new Set([
  "fish",
  "wetfood",
  "dryfood",
  "chicken",
  "meat",
  "sardine",
  "salmon",
  "milk",
]);
const ONLINE_WINDOW_SECONDS = 45;
const MAX_BATCH_FEEDS = 120;

let schemaInitialized = false;

export function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export function detectCountry(request) {
  const raw =
    request?.cf?.country ||
    request?.headers?.get("CF-IPCountry") ||
    "US";
  const code = String(raw).trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "T1") {
    return code;
  }
  return "US";
}

export function sanitizeSessionId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeTreat(raw) {
  const value = String(raw || "sardine").toLowerCase();
  return VALID_TREATS.has(value) ? value : "sardine";
}

export function sanitizeFeedCount(raw) {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 0;
  return Math.min(n, MAX_BATCH_FEEDS);
}

export async function ensureSchema(db) {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS country_stats (
        country TEXT PRIMARY KEY,
        feeds INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS online_sessions (
        session_id TEXT PRIMARY KEY,
        country TEXT NOT NULL,
        last_seen INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_online_sessions_last_seen
      ON online_sessions (last_seen)
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_online_sessions_country
      ON online_sessions (country, last_seen)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS recent_feeds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        country TEXT NOT NULL,
        treat TEXT NOT NULL,
        count INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_recent_feeds_created_at
      ON recent_feeds (created_at DESC)
    `),
  ]);
  schemaInitialized = true;
}

export async function touchSession(db, sessionId, country, nowSec) {
  if (!sessionId) return;
  await db
    .prepare(
      `INSERT INTO online_sessions (session_id, country, last_seen)
       VALUES (?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         country = excluded.country,
         last_seen = excluded.last_seen`
    )
    .bind(sessionId, country, nowSec)
    .run();
}

export async function recordFeed(db, { sessionId, country, count, treat, nowSec }) {
  const statements = [
    db
      .prepare(
        `INSERT INTO country_stats (country, feeds, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(country) DO UPDATE SET
           feeds = country_stats.feeds + excluded.feeds,
           updated_at = excluded.updated_at`
      )
      .bind(country, count, nowSec),
    db
      .prepare(
        `INSERT INTO recent_feeds (country, treat, count, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(country, treat, count, nowSec),
    db.prepare(
      `DELETE FROM recent_feeds
       WHERE id NOT IN (
         SELECT id FROM recent_feeds ORDER BY id DESC LIMIT 30
       )`
    ),
  ];

  if (sessionId) {
    statements.push(
      db
        .prepare(
          `INSERT INTO online_sessions (session_id, country, last_seen)
           VALUES (?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET
             country = excluded.country,
             last_seen = excluded.last_seen`
        )
        .bind(sessionId, country, nowSec)
    );
  }

  await db.batch(statements);
}

export async function getGlobalSnapshot(db, viewerCountry, nowSec) {
  const cutoff = nowSec - ONLINE_WINDOW_SECONDS;

  const [, statsRes, onlineRes, recentRes] = await db.batch([
    db.prepare(`DELETE FROM online_sessions WHERE last_seen < ?`).bind(cutoff),
    db.prepare(`SELECT country, feeds FROM country_stats ORDER BY feeds DESC LIMIT 120`),
    db
      .prepare(
        `SELECT country, COUNT(*) AS online
         FROM online_sessions
         WHERE last_seen >= ?
         GROUP BY country
         ORDER BY online DESC`
      )
      .bind(cutoff),
    db.prepare(
      `SELECT id, country, treat, count, created_at
       FROM recent_feeds
       ORDER BY id DESC
       LIMIT 14`
    ),
  ]);

  const merged = new Map();

  for (const row of statsRes.results || []) {
    merged.set(row.country, {
      code: row.country,
      feeds: Number(row.feeds) || 0,
      online: 0,
    });
  }

  for (const row of onlineRes.results || []) {
    const existing = merged.get(row.country) || {
      code: row.country,
      feeds: 0,
      online: 0,
    };
    existing.online = Number(row.online) || 0;
    merged.set(row.country, existing);
  }

  if (!merged.has(viewerCountry)) {
    merged.set(viewerCountry, {
      code: viewerCountry,
      feeds: 0,
      online: 1,
    });
  }

  const countries = Array.from(merged.values()).sort((a, b) => {
    if (b.feeds !== a.feeds) return b.feeds - a.feeds;
    return b.online - a.online;
  });

  let totalFeeds = 0;
  let totalOnline = 0;
  let activeCountries = 0;

  for (const item of countries) {
    totalFeeds += item.feeds;
    totalOnline += item.online;
    if (item.online > 0) activeCountries += 1;
  }

  return {
    mode: "live",
    serverTime: nowSec,
    viewerCountry,
    totalFeeds,
    totalOnline: Math.max(totalOnline, 1),
    activeCountries: Math.max(activeCountries, 1),
    countries,
    recent: (recentRes.results || []).map((row) => ({
      id: row.id,
      country: row.country,
      treat: row.treat,
      count: Number(row.count) || 1,
      ts: Number(row.created_at) || nowSec,
    })),
  };
}

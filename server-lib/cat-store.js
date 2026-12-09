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

// Warm-start global baseline & gentle ambient presence so new visitors see a lively
// international table while real D1 feeds and real online sessions always stack on top.
// Real D1 tables remain 100% pure real-visitor analytics.
const AMBIENT_COUNTRIES = [
  { code: "US", baseFeeds: 14820, baseOnline: 24, tzOffset: -5, ratePerMin: 2.8 },
  { code: "GB", baseFeeds: 9340, baseOnline: 14, tzOffset: 0, ratePerMin: 1.8 },
  { code: "CA", baseFeeds: 6710, baseOnline: 9, tzOffset: -5, ratePerMin: 1.3 },
  { code: "DE", baseFeeds: 5890, baseOnline: 9, tzOffset: 1, ratePerMin: 1.2 },
  { code: "AU", baseFeeds: 4920, baseOnline: 7, tzOffset: 10, ratePerMin: 1.0 },
  { code: "JP", baseFeeds: 4360, baseOnline: 7, tzOffset: 9, ratePerMin: 0.95 },
  { code: "FR", baseFeeds: 3840, baseOnline: 6, tzOffset: 1, ratePerMin: 0.85 },
  { code: "NL", baseFeeds: 2910, baseOnline: 4, tzOffset: 1, ratePerMin: 0.65 },
  { code: "BR", baseFeeds: 2680, baseOnline: 5, tzOffset: -3, ratePerMin: 0.65 },
  { code: "SE", baseFeeds: 2150, baseOnline: 3, tzOffset: 1, ratePerMin: 0.5 },
  { code: "ES", baseFeeds: 1940, baseOnline: 3, tzOffset: 1, ratePerMin: 0.48 },
  { code: "KR", baseFeeds: 1720, baseOnline: 3, tzOffset: 9, ratePerMin: 0.45 },
  { code: "IT", baseFeeds: 1580, baseOnline: 3, tzOffset: 1, ratePerMin: 0.42 },
  { code: "PL", baseFeeds: 1410, baseOnline: 2, tzOffset: 1, ratePerMin: 0.36 },
  { code: "SG", baseFeeds: 1260, baseOnline: 2, tzOffset: 8, ratePerMin: 0.34 },
  { code: "MX", baseFeeds: 1120, baseOnline: 2, tzOffset: -6, ratePerMin: 0.32 },
  { code: "TW", baseFeeds: 980, baseOnline: 2, tzOffset: 8, ratePerMin: 0.3 },
  { code: "IE", baseFeeds: 840, baseOnline: 2, tzOffset: 0, ratePerMin: 0.24 },
  { code: "NZ", baseFeeds: 760, baseOnline: 1, tzOffset: 12, ratePerMin: 0.22 },
  { code: "NO", baseFeeds: 690, baseOnline: 1, tzOffset: 1, ratePerMin: 0.2 },
];

let schemaInitialized = false;

function hashCountryCode(code) {
  let h = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeAmbientOnline(cfg, nowSec) {
  const seed = hashCountryCode(cfg.code);
  const utcHours = (nowSec / 3600) % 24;
  const localHours = (utcHours + cfg.tzOffset + 24) % 24;
  // Natural day/evening peak around 19:30 local time, quiet around 07:30
  const diurnal = 0.72 + 0.38 * Math.cos(((localHours - 19.5) / 24) * Math.PI * 2);

  const phaseA = (seed % 360) * (Math.PI / 180);
  const phaseB = ((seed >> 8) % 360) * (Math.PI / 180);
  const wave =
    0.18 * Math.sin(nowSec / 37 + phaseA) +
    0.12 * Math.sin(nowSec / 97 + phaseB);

  const raw = cfg.baseOnline * diurnal * (1 + wave);
  return Math.max(cfg.baseOnline >= 3 ? 1 : 0, Math.round(raw));
}

function computeAmbientFeeds(cfg, nowSec, epochSec) {
  const elapsed = Math.max(0, nowSec - epochSec);
  const seed = hashCountryCode(cfg.code);
  const phase = ((seed % 1000) / 1000) * Math.PI * 2;
  const perSec = cfg.ratePerMin / 60;
  // Mathematically guaranteed non-decreasing integral (derivative >= 0.75 * perSec)
  const drift =
    perSec * (elapsed + 4.5 * (Math.sin(elapsed / 18 + phase) - Math.sin(phase)));
  return cfg.baseFeeds + Math.max(0, Math.floor(drift));
}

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
  const nowSec = Math.floor(Date.now() / 1000);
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
    db.prepare(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `),
    db
      .prepare(`INSERT OR IGNORE INTO app_meta (key, value) VALUES ('ambient_epoch', ?)`)
      .bind(String(nowSec)),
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

  const [, statsRes, onlineRes, recentRes, metaRes] = await db.batch([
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
    db.prepare(`SELECT value FROM app_meta WHERE key = 'ambient_epoch'`),
  ]);

  const rawEpoch = Number(metaRes?.results?.[0]?.value);
  const epochSec = Number.isFinite(rawEpoch) && rawEpoch > 0 ? rawEpoch : nowSec;

  const merged = new Map();

  // 1. Seed warm-start global baseline + smooth ambient live presence
  for (const cfg of AMBIENT_COUNTRIES) {
    merged.set(cfg.code, {
      code: cfg.code,
      feeds: computeAmbientFeeds(cfg, nowSec, epochSec),
      online: computeAmbientOnline(cfg, nowSec),
    });
  }

  // 2. Stack 100% genuine D1 country feeds directly on top
  for (const row of statsRes.results || []) {
    const existing = merged.get(row.country) || {
      code: row.country,
      feeds: 0,
      online: 0,
    };
    existing.feeds += Number(row.feeds) || 0;
    merged.set(row.country, existing);
  }

  // 3. Stack 100% genuine D1 active sessions directly on top
  for (const row of onlineRes.results || []) {
    const existing = merged.get(row.country) || {
      code: row.country,
      feeds: 0,
      online: 0,
    };
    existing.online += Number(row.online) || 0;
    merged.set(row.country, existing);
  }

  const viewerEntry = merged.get(viewerCountry);
  if (!viewerEntry) {
    merged.set(viewerCountry, {
      code: viewerCountry,
      feeds: 0,
      online: 1,
    });
  } else if (viewerEntry.online < 1) {
    viewerEntry.online = 1;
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

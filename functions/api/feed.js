import {
  detectCountry,
  ensureSchema,
  getGlobalSnapshot,
  jsonResponse,
  recordFeed,
  sanitizeFeedCount,
  sanitizeSessionId,
  sanitizeTreat,
} from "../../server-lib/cat-store.js";

export async function onRequestOptions() {
  return jsonResponse({ ok: true }, 200);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env?.DB;

  if (!db) {
    return jsonResponse(
      {
        error: "D1 database binding 'DB' is not configured.",
        hint: "Bind a Cloudflare D1 database as 'DB' in Pages Settings -> Functions.",
      },
      503
    );
  }

  try {
    await ensureSchema(db);
    const body = await request.json().catch(() => ({}));
    const nowSec = Math.floor(Date.now() / 1000);
    const country = detectCountry(request);
    const sessionId = sanitizeSessionId(body?.sessionId);
    const count = sanitizeFeedCount(body?.count);
    const treat = sanitizeTreat(body?.treat);

    if (count > 0) {
      await recordFeed(db, { sessionId, country, count, treat, nowSec });
    }

    const snapshot = await getGlobalSnapshot(db, country, nowSec);
    return jsonResponse(snapshot, 200);
  } catch (err) {
    return jsonResponse(
      { error: "Failed to record treat", detail: err?.message },
      500
    );
  }
}

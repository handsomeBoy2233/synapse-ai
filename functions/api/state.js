import {
  detectCountry,
  ensureSchema,
  getGlobalSnapshot,
  jsonResponse,
  sanitizeSessionId,
  touchSession,
} from "../../server-lib/cat-store.js";

export async function onRequestOptions() {
  return jsonResponse({ ok: true }, 200);
}

export async function onRequestGet(context) {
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
    const nowSec = Math.floor(Date.now() / 1000);
    const url = new URL(request.url);
    const sessionId = sanitizeSessionId(url.searchParams.get("sid"));
    const country = detectCountry(request);

    if (sessionId) {
      await touchSession(db, sessionId, country, nowSec);
    }

    const snapshot = await getGlobalSnapshot(db, country, nowSec);
    return jsonResponse(snapshot, 200);
  } catch (err) {
    return jsonResponse(
      { error: "Failed to read global cat bowl state", detail: err?.message },
      500
    );
  }
}


const VERSIONS = {
  rickroll: { table: "gta_players", event: "rickroll" },
  uncut: { table: "gta_uncut_players", event: "end" },
};

const schema = table => `CREATE TABLE IF NOT EXISTS ${table} (
  id TEXT PRIMARY KEY,
  first_played INTEGER NOT NULL,
  last_played INTEGER NOT NULL,
  plays INTEGER NOT NULL DEFAULT 1,
  rickrolled_at INTEGER,
  left_at INTEGER
)`;

let schemaReady = false;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function playerId(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const salt = env.GTA_SALT || "megapixel-gta6-port";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + ip));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function versionStats(db, table) {
  const totals = await db.prepare(`SELECT
      COUNT(*) AS players,
      COUNT(rickrolled_at) AS reached,
      SUM(CASE WHEN rickrolled_at IS NULL AND left_at IS NOT NULL THEN 1 ELSE 0 END) AS left_early,
      COALESCE(SUM(plays), 0) AS plays,
      MIN(first_played) AS first_played,
      MAX(last_played) AS last_played
    FROM ${table}`).first();
  const { results } = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM ${table} p2 WHERE p2.first_played <= p.first_played) AS number,
      first_played, last_played, plays, rickrolled_at AS reached_at, left_at
    FROM ${table} p ORDER BY last_played DESC LIMIT 50`).all();
  return { ...totals, left_early: totals.left_early || 0, recent: results };
}

async function stats(db) {
  const rickroll = await versionStats(db, VERSIONS.rickroll.table);
  const uncut = await versionStats(db, VERSIONS.uncut.table);
  const { everyone } = await db.prepare(`SELECT COUNT(*) AS everyone FROM
    (SELECT id FROM ${VERSIONS.rickroll.table} UNION SELECT id FROM ${VERSIONS.uncut.table})`).first();
  return { everyone, rickroll, uncut };
}

export async function onRequest({ request, env, params }) {
  const db = env.GTA_DB;
  if (!db) return json({ error: "The GTA_DB database is not connected yet." }, 503);
  if (!schemaReady) {
    for (const { table } of Object.values(VERSIONS)) await db.prepare(schema(table)).run();
    schemaReady = true;
  }

  const action = params.action;
  if (action === "stats" && request.method === "GET") return json(await stats(db));
  if (request.method !== "POST") return json({ error: "Not found" }, 404);

  const version = new URL(request.url).pathname.startsWith("/grand-theft-gta/") ? VERSIONS.uncut : VERSIONS.rickroll;
  const table = version.table;
  const id = await playerId(request, env);
  const now = Date.now();
  if (action === "play") {
    await db.prepare(`INSERT INTO ${table} (id, first_played, last_played) VALUES (?1, ?2, ?2)
      ON CONFLICT(id) DO UPDATE SET last_played = ?2, plays = plays + 1`).bind(id, now).run();
  } else if (action === version.event) {
    await db.prepare(`UPDATE ${table} SET rickrolled_at = COALESCE(rickrolled_at, ?2) WHERE id = ?1`).bind(id, now).run();
  } else if (action === "leave") {
    await db.prepare(`UPDATE ${table} SET left_at = ?2 WHERE id = ?1 AND rickrolled_at IS NULL`).bind(id, now).run();
  } else {
    return json({ error: "Not found" }, 404);
  }
  const { players } = await db.prepare(`SELECT COUNT(*) AS players FROM ${table}`).first();
  return json({ ok: true, players });
}

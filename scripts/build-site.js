import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const client = path.join(dist, "client");

const files = [
  "index.html",
  "stats.html",
  "games.html",
  "guess.html",
  "make-game.html",
  "car-detail.html",
  "styles.css",
  "app.js",
  "stats.js",
  "guess.js",
  "make-game.js",
  "car-detail.js",
  "collection-sync.js",
  "site.js",
  "speech.js",
  "collection.json"
];

const directories = ["images", "audio"];
const dataFiles = ["cars.json", "image-sources.json", "wiki-source-audit.json"];

await mkdir(path.join(dist, "server"), { recursive: true });
await mkdir(client, { recursive: true });
await mkdir(path.join(client, "data"), { recursive: true });
await mkdir(path.join(dist, ".openai"), { recursive: true });

await Promise.all(files.map(file => cp(path.join(root, file), path.join(client, file))));
await Promise.all(dataFiles.map(file => (
  cp(path.join(root, "data", file), path.join(client, "data", file))
)));
await Promise.all(directories.map(directory => (
  cp(path.join(root, directory), path.join(client, directory), { recursive: true })
)));
await cp(
  path.join(root, ".openai", "hosting.json"),
  path.join(dist, ".openai", "hosting.json")
);

const worker = `const EMPTY_COLLECTION = { version: 1, updatedAt: null, cars: {} };
const CREATE_COLLECTION_TABLE = "CREATE TABLE IF NOT EXISTS collection_state (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)";

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function timestamp(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : 0;
}

function mergeCollections(current, incoming) {
  const cars = {};
  const ids = new Set([
    ...Object.keys(current?.cars || {}),
    ...Object.keys(incoming?.cars || {})
  ]);
  for (const id of ids) {
    const savedCar = current?.cars?.[id];
    const incomingCar = incoming?.cars?.[id];
    if (!savedCar) cars[id] = incomingCar;
    else if (!incomingCar) cars[id] = savedCar;
    else {
      const savedTime = timestamp(savedCar.modifiedAt || current.updatedAt);
      const incomingTime = timestamp(incomingCar.modifiedAt || incoming.updatedAt);
      cars[id] = incomingTime >= savedTime ? incomingCar : savedCar;
    }
  }
  return {
    version: Math.max(Number(current?.version) || 1, Number(incoming?.version) || 1),
    updatedAt: timestamp(incoming?.updatedAt) >= timestamp(current?.updatedAt)
      ? incoming?.updatedAt
      : current?.updatedAt,
    cars
  };
}

async function ensureCollectionTable(db) {
  await db.prepare(CREATE_COLLECTION_TABLE).run();
}

async function readCollection(db) {
  const row = await db.prepare("SELECT payload FROM collection_state WHERE id = ?")
    .bind("primary")
    .first();
  if (!row?.payload) return EMPTY_COLLECTION;
  try {
    return JSON.parse(row.payload);
  } catch {
    return EMPTY_COLLECTION;
  }
}

async function writeCollection(db, value) {
  await db.prepare(
    "INSERT INTO collection_state (id, payload, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at"
  ).bind("primary", JSON.stringify(value), value.updatedAt || new Date().toISOString()).run();
}

async function handleCollection(request, env) {
  if (!env.DB) return json({ error: "Database unavailable" }, 503);
  await ensureCollectionTable(env.DB);

  if (request.method === "GET") {
    return json(await readCollection(env.DB));
  }

  if (request.method === "PUT") {
    const text = await request.text();
    if (text.length > 2_000_000) return json({ error: "Collection payload too large" }, 413);
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    if (!value || typeof value !== "object" || !value.cars || typeof value.cars !== "object" || Array.isArray(value.cars)) {
      return json({ error: "Invalid collection" }, 400);
    }
    value.version = Number(value.version) || 1;
    value.updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : new Date().toISOString();
    const merged = mergeCollections(await readCollection(env.DB), value);
    await writeCollection(env.DB, merged);
    return json(merged);
  }

  return json({ error: "Method not allowed" }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/collection") return handleCollection(request, env);
    return env.ASSETS.fetch(request);
  }
};
`;

await writeFile(path.join(dist, "server", "index.js"), worker, "utf8");
console.log("FH6 site build complete.");

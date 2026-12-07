// Adds a readable `engine` label to each car in data/cars.json, sourced from
// bilibilitoy's public FH6 catalog (engine layout, aspiration, displacement),
// matched to this project's slugs through data/game-car-ids.json.
//
// Idempotent: re-run after the catalog or the id crosswalk changes. Cars with
// no catalog match keep whatever engine value they already had (usually none).
import { readCarDatabase, writeCarDatabase, projectRoot, formatEngineLabel } from "./car-database.js";
import { readFileSync } from "node:fs";
import path from "node:path";

const CATALOG_URL = "https://www.bilibilitoy.com/toy/forzahorizon6/data/catalog.zh.json";
const CROSSWALK_FILE = path.join(projectRoot, "data", "game-car-ids.json");

async function main() {
  const response = await fetch(CATALOG_URL);
  if (!response.ok) throw new Error(`${CATALOG_URL} -> HTTP ${response.status}`);
  const catalog = await response.json();
  const byGameId = new Map(catalog.cars.map((car) => [String(car.id), car]));
  const crosswalk = JSON.parse(readFileSync(CROSSWALK_FILE, "utf8")); // gameId -> slug

  const entryBySlug = new Map();
  for (const [gameId, slug] of Object.entries(crosswalk)) {
    const entry = byGameId.get(gameId);
    if (entry) entryBySlug.set(slug, entry);
  }

  const database = readCarDatabase();
  let set = 0;
  for (const car of database.cars) {
    const entry = entryBySlug.get(car.id);
    const label = entry && formatEngineLabel(entry);
    if (label && !car.engineSource) {
      car.engine = label;
      set += 1;
    } else if (car.engine) {
      car.engine = car.engine.replace(/^(.*?)\s+(\d+(?:\.\d+)?L)$/, "$2 $1");
    }
    if (!car.drivetrain && entry?.drive) car.drivetrain = entry.drive;
  }
  writeCarDatabase(database);
  console.log(`set engine on ${set}/${database.cars.length} cars in data/cars.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

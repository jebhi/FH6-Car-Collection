import { access, cp, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public-site");
const output = path.join(root, "dist-public");

const files = [
  [path.join(source, "index.html"), path.join(output, "index.html")],
  [path.join(source, "guess.html"), path.join(output, "guess.html")],
  [path.join(source, "public.css"), path.join(output, "public.css")],
  [path.join(source, "catalog.js"), path.join(output, "catalog.js")],
  [path.join(source, "_headers"), path.join(output, "_headers")],
  [path.join(root, "styles.css"), path.join(output, "styles.css")],
  [path.join(root, "guess.js"), path.join(output, "guess.js")],
  [path.join(root, "data", "cars.json"), path.join(output, "data", "cars.json")],
  [path.join(root, "images", "placeholder-car.svg"), path.join(output, "images", "placeholder-car.svg")]
];

await mkdir(path.join(output, "data"), { recursive: true });
await mkdir(path.join(output, "images"), { recursive: true });
await Promise.all(files.map(([from, to]) => cp(from, to)));
await cp(path.join(root, "images", "cars"), path.join(output, "images", "cars"), { recursive: true });

const database = JSON.parse(await readFile(path.join(output, "data", "cars.json"), "utf8"));
if (!Array.isArray(database?.cars) || database.cars.length !== 627) {
  throw new Error(`Public database validation failed: ${database?.cars?.length ?? 0} cars`);
}

const forbidden = [
  "app.js", "collection.json", "collection-sync.js", "stats.html", "stats.js",
  "car-detail.html", "car-detail.js", "games.html", "make-game.html", "make-game.js",
  "site.js", "speech.js"
];

for (const file of forbidden) {
  try {
    await access(path.join(output, file));
    throw new Error(`Forbidden public asset exists: ${file}`);
  } catch (error) {
    if (error?.message?.startsWith("Forbidden public asset")) throw error;
  }
}

console.log(`FH6 public site build complete: ${database.cars.length} cars, catalog + guessing only.`);

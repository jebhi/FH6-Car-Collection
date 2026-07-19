import { cp, mkdir } from "node:fs/promises";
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

await mkdir(client, { recursive: true });
await mkdir(path.join(client, "data"), { recursive: true });

await Promise.all(files.map(file => cp(path.join(root, file), path.join(client, file))));
await Promise.all(dataFiles.map(file => (
  cp(path.join(root, "data", file), path.join(client, "data", file))
)));
await Promise.all(directories.map(directory => (
  cp(path.join(root, directory), path.join(client, directory), { recursive: true })
)));

console.log("FH6 site build complete.");

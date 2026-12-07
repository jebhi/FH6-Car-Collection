import fs from "node:fs";
import path from "node:path";
import { projectRoot, readCarDatabase, writeCarDatabase, formatEngineLabel } from "./car-database.js";
import { parseWikiCars } from "./sync-wiki-data.js";

const api = "https://forza.fandom.com/api.php";
const database = readCarDatabase();
const audit = JSON.parse(fs.readFileSync(path.join(projectRoot, "data/wiki-source-audit.json"), "utf8"));
const recentIds = new Set(audit.addedVehicles.map(car => car.id));
const imageDirectory = path.join(projectRoot, "images/cars");
const sourcesPath = path.join(projectRoot, "data/image-sources.json");
const sources = JSON.parse(fs.readFileSync(sourcesPath, "utf8"));
const existingImages = new Set(fs.readdirSync(imageDirectory).map(file => file.replace(/\.[^.]+$/, "")));
const classificationsOnly = process.argv.includes("--classifications-only");
const missingOnly = process.argv.includes("--missing-only");
const carTypes = new Map(database.cars.filter(car => car.carType).map(car => [car.carType.toLowerCase(), car.carType]));
const targets = database.cars.filter(car => classificationsOnly
  ? !car.carType
  : (!missingOnly && recentIds.has(car.id)) || !car.engine || !car.drivetrain);

async function wikiRequest(parameters) {
  const url = new URL(api);
  url.search = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...parameters });
  const response = await fetch(url, {
    headers: { "User-Agent": "FH6-Car-Collection/1.0" },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`Wiki HTTP ${response.status}`);
  return response.json();
}

function infoboxFields(text) {
  const infobox = text.match(/\{\{CarInfobox\b([\s\S]*?)\n\}\}/i)?.[1] || "";
  return Object.fromEntries([...infobox.matchAll(/^\|\s*(\w+)\s*=\s*([^\n]*)/gm)]
    .map(([, key, value]) => [key.toLowerCase(), value.trim()]));
}

function readEngine(fields) {
  if (fields.aspiration?.toLowerCase() === "e" || fields.type?.toLowerCase() === "e") return "电动机";
  const engine = fields.engine?.match(/\b([IFVW]\d+)\b/i)?.[1]?.toUpperCase()
    || (/rotary|rotor/i.test(fields.engine || "") ? "Rotary" : "");
  const aspirations = {
    n: "NA", na: "NA", t: "T", tt: "TT", s: "PDSC", sc: "PDSC",
    csc: "CSC", cs: "CSC", pds: "PDSC", st: "T", tsc: "TSC",
    th: "T", tth: "TT", sh: "PDSC", nh: "NA"
  };
  return formatEngineLabel({
    engine,
    aspiration: aspirations[fields.aspiration?.toLowerCase()],
    displacement: Number.parseFloat(fields.disp) * 1000
  });
}

async function recoverImage(car, file) {
  if (!file || existingImages.has(car.id)) return;
  const payload = await wikiRequest({ action: "query", titles: `File:${file}`, prop: "imageinfo", iiprop: "url" });
  const imageUrl = payload.query?.pages?.[0]?.imageinfo?.[0]?.url;
  if (!imageUrl) return;
  const response = await fetch(imageUrl, { signal: AbortSignal.timeout(30000) });
  const mime = response.headers.get("content-type") || "";
  if (!response.ok || !mime.startsWith("image/")) return;
  const extension = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[mime.split(";")[0]];
  if (!extension) return;
  fs.writeFileSync(path.join(imageDirectory, `${car.id}.${extension}`), Buffer.from(await response.arrayBuffer()));
  existingImages.add(car.id);
  sources[car.id] = { source: imageUrl, page: car.engineSource || `https://forza.fandom.com/wiki/${encodeURIComponent(car.vehicle.replace(/ /g, "_"))}` };
  console.log(`  Recovered image: ${car.id}`);
}

let engines = 0;
let drivetrains = 0;
const listPayload = await wikiRequest({ action: "parse", page: "Forza Horizon 6/Cars", prop: "wikitext" });
if (!listPayload.parse?.wikitext) throw new Error("Unable to load authoritative vehicle page links.");
const wikiById = new Map(parseWikiCars(listPayload.parse.wikitext).map(car => [car.id, car]));
for (const [index, car] of targets.entries()) {
  try {
    const imagePage = sources[car.id]?.page || "";
    const wiki = wikiById.get(car.catalogId) || wikiById.get(car.id);
    const title = wiki?.name || (imagePage.startsWith("https://forza.fandom.com/wiki/")
      ? decodeURIComponent(new URL(imagePage).pathname.slice("/wiki/".length)).replace(/_/g, " ")
      : car.vehicle);
    const payload = await wikiRequest({ action: "parse", page: title, prop: classificationsOnly ? "categories" : "wikitext|categories", redirects: "1" });
    if (!payload.parse) {
      console.log(`[${index + 1}/${targets.length}] No page: ${car.id}`);
      continue;
    }
    const category = (payload.parse.categories || [])
      .map(item => item.category.replace(/_/g, " "))
      .filter(name => name.endsWith(" (FH6)"))
      .map(name => carTypes.get(name.replace(/ \(FH6\)$/, "").toLowerCase()))
      .find(Boolean);
    if (category) car.carType = category;
    if (classificationsOnly) {
      writeCarDatabase(database);
      console.log(`[${index + 1}/${targets.length}] ${car.fullName}: ${car.carType || "category unavailable"}`);
      continue;
    }
    const text = payload.parse.wikitext;
    const fields = infoboxFields(text);
    if (!wiki && Number(fields.year) !== Number(car.year)) {
      console.log(`[${index + 1}/${targets.length}] Different model year: ${car.id}`);
      continue;
    }
    const engine = readEngine(fields);
    if (engine) {
      car.engine = engine;
      car.engineSource = `https://forza.fandom.com/wiki/${encodeURIComponent(payload.parse.title.replace(/ /g, "_"))}`;
      engines += 1;
    }
    const lead = text.split(/\n==/)[0];
    const drive = lead.match(/\b(rear|front|all|four)-wheel[- ]drive\b/i)?.[1]?.toLowerCase();
    const layout = { ff: "FWD", fr: "RWD", mr: "RWD", rr: "RWD", rmr: "RWD", f4: "AWD", m4: "AWD", r4: "AWD", fa: "AWD", ma: "AWD", ra: "AWD" };
    const drivetrain = { rear: "RWD", front: "FWD", all: "AWD", four: "AWD" }[drive] || layout[fields.layout?.toLowerCase()];
    if (drivetrain) {
      car.drivetrain = drivetrain;
      drivetrains += 1;
    }
    writeCarDatabase(database);
    await recoverImage(car, fields.image);
    console.log(`[${index + 1}/${targets.length}] ${car.fullName}: ${car.engine || "engine unavailable"} / ${car.drivetrain || "drive unavailable"}`);
  } catch (error) {
    console.log(`[${index + 1}/${targets.length}] ${car.id}: ${error.message}`);
  }
}
writeCarDatabase(database);
fs.writeFileSync(sourcesPath, `${JSON.stringify(sources, null, 2)}\n`);
const manifest = fs.readdirSync(imageDirectory).filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
fs.writeFileSync(path.join(imageDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ engines, drivetrains, missingEngines: database.cars.filter(car => !car.engine).length }));

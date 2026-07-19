import fs from "node:fs";
import path from "node:path";
import { getCarIndex, readCarDatabase, writeCarDatabase } from "./car-database.js";

const csvFile = process.argv[2];
const checkOnly = process.argv.includes("--check");

if (!csvFile) {
  throw new Error("Usage: node scripts/import-seasonal-events.js <csv-file> [--check]");
}

const database = readCarDatabase();
const carIndex = getCarIndex(database);
const rows = parseCsv(fs.readFileSync(path.resolve(csvFile), "utf8"));
const headers = rows.shift().map((value, index) => index === 0 ? value.replace(/^\uFEFF/, "").trim() : value.trim());
const records = rows
  .filter(row => row.some(value => value.trim()))
  .map(row => Object.fromEntries(headers.map((header, index) => [header, (row[index] || "").trim()])));

const referenceIndex = new Map();
for (const car of database.cars) {
  const key = normalizeVehicleName(car.fullName);
  if (!referenceIndex.has(key)) referenceIndex.set(key, []);
  referenceIndex.get(key).push(car);
}

const eventsByCar = new Map();
const errors = [];
for (const record of records) {
  const yearHint = record["车辆"].match(/\((\d{4})\)$/)?.[1];
  const candidates = referenceIndex.get(normalizeVehicleName(record["车辆"])) || [];
  const matches = yearHint
    ? candidates.filter(car => Number(car.year) === Number(yearHint) || car.catalogId.startsWith(`${yearHint}-`))
    : candidates;
  if (matches.length !== 1) {
    errors.push(`${record["车辆"]}: matched ${matches.length} cars${matches.length ? ` (${matches.map(car => car.catalogId).join(", ")})` : ""}`);
    continue;
  }

  const id = matches[0].catalogId;
  const points = Number(record["积分"].replace(/,/g, ""));
  const event = {
    series: record["赛季/范围"],
    season: record["季节"],
    rewardType: record["奖励类型"]
  };
  if (Number.isFinite(points) && points > 0) event.points = points;
  if (record["活动/备注"]) event.activity = record["活动/备注"];
  if (record["来源"]) event.source = record["来源"];
  if (!eventsByCar.has(id)) eventsByCar.set(id, []);
  eventsByCar.get(id).push(event);
}

if (errors.length) {
  throw new Error(`Seasonal event import failed:\n${errors.join("\n")}`);
}

for (const car of database.cars) car.seasonalEvents = [];
for (const [id, events] of eventsByCar) {
  const car = carIndex.get(id);
  car.seasonalEvents = events;
  if (/^Seasonal:\s*Specific series not announced$/i.test(car.collection || "")) {
    car.collection = "Seasonal";
  }
}

if (!checkOnly) {
  writeCarDatabase(database);
}

console.log(`${checkOnly ? "Validated" : "Imported"} ${records.length} records for ${eventsByCar.size} cars.`);

function normalizeVehicleName(value) {
  return String(value || "")
    .replace(/^\d{4}\s+/, "")
    .replace(/\s+\(\d{4}\)$/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function parseCsv(text) {
  const output = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === "\"") {
      if (inQuotes && next === "\"") {
        field += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(field);
      output.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    output.push(row);
  }
  return output;
}

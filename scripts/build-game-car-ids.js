// Builds data/game-car-ids.json: a crosswalk from FH6's own numeric save-file
// car ID (the `CarId` column in a decoded garage) to this project's car slug.
//
// Sources, both third-party and public:
//   - https://www.bilibilitoy.com/toy/forzahorizon6/data/catalog.zh.json
//     (id -> year/model/makeCode, used by that site's own save viewer)
//   - https://github.com/Dr-hydra/FH6-Adjust-Tool's vehicle-database.json
//     (makeCode -> English make name only; its model names are auto-generated
//     from game asset filenames and are not reliable)
//
// Only confident matches are written. A car whose catalog name does not match
// anything in data/cars.json (a newer car this project hasn't added yet, or a
// name the two sources disagree on) is left out and listed on stderr for
// manual review -- never guessed into the file.
import { readCarDatabase, projectRoot } from "./car-database.js";
import path from "node:path";
import { writeFileSync } from "node:fs";

const CATALOG_URL = "https://www.bilibilitoy.com/toy/forzahorizon6/data/catalog.zh.json";
const VEHICLE_DB_URL = "https://raw.githubusercontent.com/Dr-hydra/FH6-Adjust-Tool/main/src/FH6AdjustTool/Data/vehicle-database.json";
const OUT_FILE = path.join(projectRoot, "data", "game-car-ids.json");

const normalize = value => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return response.json();
}

function buildMakeCodeMap(vehicleDb) {
  const map = new Map();
  for (const entry of Object.values(vehicleDb)) {
    if (entry.manufacturer_code && entry.make) map.set(entry.manufacturer_code, entry.make);
  }
  for (const [code, make] of Object.entries({
    ABA: "Abarth", CIT: "Citroën", VAU: "Vauxhall", MA: "Mercedes-AMG",
    DEB: "DeBerti", EUN: "Eunos", DET: "De Tomaso", GIN: "Ginetta",
    FD: "Formula Drift", EXO: "Exomotive", AMG: "AMG Transport Dynamics",
    AZM: "Autozam", OPE: "Opel", CCM: "Casey Currie Motorsports"
  })) map.set(code, make);
  return map;
}

async function main() {
  const [catalog, vehicleDb] = await Promise.all([fetchJson(CATALOG_URL), fetchJson(VEHICLE_DB_URL)]);
  const makeCodeToName = buildMakeCodeMap(vehicleDb);
  const database = readCarDatabase();
  const bySlugName = new Map(database.cars.map((car) => [normalize(car.fullName), car.id]));

  const crosswalk = {};
  const unmatched = [];
  for (const entry of catalog.cars) {
    const make = makeCodeToName.get(entry.makeCode) || entry.makeCode;
    const name = `${entry.year} ${make} ${entry.model}`;
    const slug = bySlugName.get(normalize(name));
    if (slug) crosswalk[entry.id] = slug;
    else unmatched.push({ carId: entry.id, name });
  }

  writeFileSync(OUT_FILE, `${JSON.stringify(crosswalk, null, 2)}\n`, "utf8");
  console.log(`wrote ${Object.keys(crosswalk).length} matches to ${path.relative(projectRoot, OUT_FILE)}`);
  console.log(`${unmatched.length} catalog cars have no match in data/cars.json (new cars or naming mismatches):`);
  for (const { carId, name } of unmatched) console.log(`  ${carId}\t${name}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

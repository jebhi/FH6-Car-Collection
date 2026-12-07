import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getCarIndex, projectRoot, readCarDatabase, writeCarDatabase } from "./car-database.js";

const auditFile = path.join(projectRoot, "data", "wiki-source-audit.json");
const wikiApi = "https://forza.fandom.com/api.php?action=parse&page=Forza_Horizon_6%2FCars&prop=wikitext&format=json&formatversion=2&origin=*";
const wikiUrl = "https://forza.fandom.com/wiki/Forza_Horizon_6/Cars";
// 车辆清单规则：Initial Drive 后缀条目一律不加入车辆清单。
const excludedWikiIds = new Set([
  "2024-nissan-gt-r-nismo-initial-drive",
  "1995-porsche-911-gt2-initial-drive",
  "2025-gr-gt-prototype-initial-drive",
  "2003-honda-s2000-touge-edition",
  "1994-honda-acty-rakuraku-express",
  "2012-nissan-gt-r-black-edition-r35-touge-edition",
  "1998-subaru-impreza-22b-sti-version-touge-edition",
  "1985-toyota-sprinter-trueno-gt-apex-touge-edition"
]);

const RARITY_BY_CODE = {
  c: "COMMON",
  r: "RARE",
  e: "EPIC",
  l: "LEGENDARY",
  h: "FORZA EDITION",
  fe: "FORZA EDITION",
  forza: "FORZA EDITION",
  hor: "FORZA EDITION",
  horizon: "FORZA EDITION"
};
const COUNTRY_BY_CODE = {
  aus: "Australia",
  aut: "Austria",
  can: "Canada",
  chn: "China",
  cro: "Croatia",
  den: "Denmark",
  fra: "France",
  ger: "Germany",
  ita: "Italy",
  jpn: "Japan",
  kor: "Korea",
  swe: "Sweden",
  uk: "UK",
  usa: "USA"
};


const referenceWikiOverrides = {
  "2008-honda-civic-type-r-fd2": "2008-honda-civic-type-r",
  "2019-jimco-240-fastball-racing-class-6100-spec-trophy-truck": "2019-jimco-240-fastball-racing-spec-trophy-truck",
  "2006-formula-drift-43-dodge-viper-srt-10-acr": "2006-formula-drift-43-dodge-viper-srt10",
  "2017-volkswagen-34-andretti-rally-cross-beetle": "2017-volkswagen-34-volkswagen-andretti-rally-cross-beetle",
  "2017-ford-14-rahal-letterman-lanigan-racing-fiesta": "2017-ford-14-rahal-letterman-lanigan-racing-grc-fiesta",
  "2025-gr-gt-prototype": "2025-gr-gr-gt-prototype"
};

// Official launch-series rewards and manually verified acquisition details.
// These must win over the wiki's generic unlock codes during future syncs.
const curatedCollectionOverrides = {
  "1987-nissan-be-1": "Seasonal: Series 1 Welcome to Japan - Autumn",
  "1974-toyota-corolla-sr5": "Seasonal: Series 1 Welcome to Japan - Spring (30 points)",
  "1967-renault-8-gordini": "Seasonal: Series 1 Welcome to Japan - Winter",
  "1969-datsun-2000-roadster": "Seasonal: Series 1 Welcome to Japan - Winter",
  "2016-toyota-land-cruiser-arctic-trucks-at37": "Seasonal: Series 1 Welcome to Japan - Winter (30 points)",
  "1972-mazda-cosmo-110s-series-ii": "Festival Playlist History Reward (500 lifetime points)",
  "1989-toyota-mr2-sc": "Seasonal: Series 1 Welcome to Japan - Summer",
  "1996-toyota-starlet-glanza-v": "Seasonal: Series 1 Welcome to Japan - Spring (15 points)",
  "1989-volkswagen-rallye-golf": "Seasonal: Series 2 Horizon Decades - Summer (20 points)",
  "1999-toyota-altezza-rs200-z-edition": "Seasonal: Series 1 Welcome to Japan - Summer (15 points)",
  "1991-honda-cr-x-sir": "Seasonal: Series 1 Welcome to Japan - Autumn (30 points)",
  "2003-ford-f-150-svt-lightning": "Seasonal: Series 2 Horizon Decades - Winter (40 points)",
  "2006-mitsubishi-lancer-evolution-ix-mr": "Seasonal: Series 1 Welcome to Japan - Summer (30 points)",
  "2016-abarth-695-biposto": "Seasonal: Series 1 Welcome to Japan - Autumn",
  "2006-dodge-ram-srt-10": "Seasonal: Series 2 Horizon Decades - Winter (20 points)",
  "1997-nissan-skyline-gt-r-v-spec": "Seasonal: Series 1 Welcome to Japan - Autumn (15 points)",
  "2010-nissan-370z": "Seasonal: Series 1 Welcome to Japan - Series reward (120 points)",
  "2019-subaru-sti-s209": "Seasonal: Series 1 Welcome to Japan - Winter (15 points)",
  "2021-mini-john-cooper-works-gp": "Seasonal: Series 1 Welcome to Japan - Spring",
  "2021-aston-martin-dbx": "Seasonal: Series 1 Welcome to Japan - Autumn",
  "1988-lamborghini-countach-lp5000-qv": "Seasonal: Series 2 Horizon Decades - Summer (40 points)",
  "1993-porsche-911-turbo-s-leichtbau": "Seasonal: Series 2 Horizon Decades - Series reward (80 points)",
  "2023-lotus-emira": "Seasonal: Series 1 Welcome to Japan - Winter",
  "2018-lotus-exige-cup-430": "Seasonal: Series 2 Horizon Decades - Series reward (160 points)",
  "2020-ferrari-roma": "Seasonal: Series 3 Italian Exotics - Winter (40 points)",
  "2004-maserati-mc12": "Seasonal: Series 3 Italian Exotics - Summer (40 points)",
  "2020-lamborghini-huracan-evo": "Seasonal: Series 3 Italian Exotics - Autumn (40 points)",
  "2017-mercedes-amg-gt-r": "Seasonal: Series 2 Horizon Decades - Spring (20 points)",
  "1993-schuppan-962cr": "Seasonal: Series 2 Horizon Decades - Autumn (40 points)",
  "1998-tvr-cerbera-speed-12": "Seasonal: Series 2 Horizon Decades - Autumn (20 points)",
  "2021-mclaren-sabre": "Seasonal: Series 1 Welcome to Japan - Summer",
  "2022-ferrari-296-gtb": "Seasonal: Series 3 Italian Exotics - Series reward (160 points)",
  "2017-saleen-s7-lm": "Seasonal: Series 2 Horizon Decades - Spring (40 points)",
  "2008-mazda-furai": "Seasonal: Series 1 Welcome to Japan - Series reward (60 points)",
  "2021-pagani-huayra-r": "Seasonal: Series 3 Italian Exotics - Spring (40 points)",
  "2024-lamborghini-temerario": "Seasonal: Series 3 Italian Exotics - Series reward (80 points)",
  "1984-de-tomaso-pantera-gt5": "Seasonal: Series 3 Italian Exotics - Summer (20 points)",
  "2017-abarth-124-spider": "Seasonal: Series 3 Italian Exotics - Autumn (20 points)",
  "1982-lancia-037-stradale": "Seasonal: Series 3 Italian Exotics - Winter (20 points)",
  "2022-lamborghini-huracan-evo-spyder": "Seasonal: Series 3 Italian Exotics - Spring (20 points)",
  "1999-dodge-viper-gts-acr-forza-edition": "VIP Membership",
  "2020-lotus-evija-forza-edition": "VIP Membership",
  "2019-toyota-tacoma-trd-pro-forza-edition": "VIP Membership",
  "2017-ferrari-j50-preorder-car": "Autoshow DLC: Pre-order Bonus, Preorder Bonus",
  "2024-chevrolet-corvette-e-ray": "Autoshow, Wheelspin, Loyalty Reward: Forza Motorsport (2023)",
  "2021-mercedes-amg-mercedes-amg-one": "Autoshow, Wheelspin, Loyalty Reward: Forza Horizon 5",
  "2016-aston-martin-vulcan": "Autoshow, Wheelspin, Loyalty Reward: Forza Horizon 4",
  "2016-lamborghini-centenario-lp-770-4": "Autoshow, Wheelspin, Loyalty Reward: Forza Horizon 3",
  "2014-lamborghini-huracan-lp-610-4": "Autoshow, Wheelspin, Loyalty Reward: Forza Horizon 2",
  "2013-srt-viper-gts": "Autoshow, Wheelspin, Loyalty Reward: Forza Horizon"
};

function applyCuratedCollections(database) {
  const carIndex = getCarIndex(database);
  let changed = 0;
  Object.entries(curatedCollectionOverrides).forEach(([id, collection]) => {
    const car = carIndex.get(id);
    if (!car) throw new Error(`Curated collection vehicle is missing: ${id}`);
    if (car.collection !== collection || car.addOns) changed += 1;
    car.collection = collection;
    car.addOns = "";
  });
  return changed;
}


function createCarId(year, name) {
  return `${year}-${name}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function groupForPi(pi) {
  if (!Number.isFinite(pi)) return "";
  if (pi >= 900) return "R";
  if (pi >= 800) return "S2";
  if (pi >= 700) return "S1";
  if (pi >= 600) return "A";
  if (pi >= 500) return "B";
  if (pi >= 400) return "C";
  return "D";
}

function splitTemplate(text) {
  const parts = [];
  let current = "";
  let linkDepth = 0;
  let templateDepth = 0;

  for (let index = 0; index < text.length; index += 1) {
    const pair = text.slice(index, index + 2);
    if (pair === "[[") {
      linkDepth += 1;
      current += pair;
      index += 1;
      continue;
    }
    if (pair === "]]" && linkDepth) {
      linkDepth -= 1;
      current += pair;
      index += 1;
      continue;
    }
    if (pair === "{{") {
      templateDepth += 1;
      current += pair;
      index += 1;
      continue;
    }
    if (pair === "}}" && templateDepth) {
      templateDepth -= 1;
      current += pair;
      index += 1;
      continue;
    }
    if (text[index] === "|" && linkDepth === 0 && templateDepth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += text[index];
  }
  parts.push(current.trim());
  return parts;
}

function parseNamedParameters(parts) {
  const named = {};
  parts.slice(14).forEach(part => {
    const separator = part.indexOf("=");
    if (separator < 0) return;
    named[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
  });
  return named;
}

function journalSource(prefix, named) {
  const points = named.points || "?";
  const category = named.cat || "Collection Journal";
  const journal = `Collection Journal (${category}: ${points} points)`;
  return prefix ? `${prefix}, ${journal}` : journal;
}

function decodeUnlock(code, named) {
  const band = named.band || "?";
  const fixed = {
    auto: "Autoshow",
    w: `Earn the ${band} wristband`,
    whw: `Wheelspin, Earn the ${band} wristband`,
    wh: "Wheelspin",
    barn: `Barn Find${named.barn ? `: ${named.barn}` : ""}`,
    treasure: `Treasure Car${named.treasure ? `: ${named.treasure}` : ""}`,
    cm: `Car Mastery${named.cm ? `: ${named.cm}` : ""}`,
    htf: "Hard to Find",
    awh: "Autoshow, Wheelspin",
    as: "Autoshow, Complete the Prologue",
    awhs: "Autoshow, Wheelspin, Complete the Prologue",
    ay: "Autoshow, Earn the Yellow wristband",
    awhy: "Autoshow, Wheelspin, Earn the Yellow wristband",
    awhl: "Autoshow, Wheelspin, Loyalty Reward",
    af: `Aftermarket Car${named.location ? ` (${named.location})` : ""}`,
    aaf: "Autoshow, Aftermarket Car",
    awhaf: "Autoshow, Wheelspin, Aftermarket Car",
    pass: "Autoshow DLC: Car Pass",
    wtac: "Autoshow DLC: Time Attack Car Pack",
    ita: "Autoshow DLC: Italian Passion Car Pack",
    wp: "Autoshow DLC: Welcome Pack",
    vip: "Gifted DLC: VIP Membership",
    preorder: "Gifted: Pre-order Bonus",
    promo: `Promotional${named.promo ? `: ${named.promo}` : ""}`,
    apromo: `Autoshow, Promotional${named.promo ? `: ${named.promo}` : ""}`,
    un: "Unobtainable"
  };
  if (fixed[code]) return fixed[code];
  const journals = {
    j: "",
    aj: "Autoshow",
    whj: "Wheelspin",
    awhj: "Autoshow, Wheelspin",
    aafj: "Autoshow, Aftermarket Car",
    whafj: "Wheelspin, Aftermarket Car",
    awhafj: "Autoshow, Wheelspin, Aftermarket Car"
  };
  if (Object.hasOwn(journals, code)) return journalSource(journals[code], named);
  return "Unknown unlock requirements";
}

export function parseWikiCars(wikitext) {
  const cars = new Map();
  const pattern = /\{\{CarListStatsFH6\|([^\n]+?)\}\}/g;
  for (const match of wikitext.matchAll(pattern)) {
    const parts = splitTemplate(match[1]);
    const name = parts[0];
    const canonicalName = name.replace(/\s*\(\d{4}\)/g, "").replace(/\s{2,}/g, " ").trim();
    const year = Number(parts[2]);
    const rarityCode = String(parts[3] || "").trim().toLowerCase();
    const unlockCode = String(parts[5] || "").trim().toLowerCase();
    const named = parseNamedParameters(parts);
    if (!name || !Number.isFinite(year)) continue;
    let variantName = canonicalName;
    if (["h", "fe", "forza", "hor", "horizon"].includes(rarityCode) && !/forza edition/i.test(variantName)) {
      variantName += " Forza Edition";
    }
    if (unlockCode === "wp" && !/welcome pack/i.test(variantName)) variantName += " Welcome Pack";
    if (unlockCode === "preorder" && !/preorder car/i.test(variantName)) variantName += " Preorder Car";
    const car = {
      id: createCarId(year, variantName),
      name,
      canonicalName,
      variantName,
      year,
      rarity: RARITY_BY_CODE[rarityCode] || "UNKNOWN",
      price: Number(String(parts[4] || "").replace(/[^\d.]/g, "")) || null,
      collection: decodeUnlock(unlockCode, named),
      unlockCode,
      speed: Number(parts[6]) || null,
      handling: Number(parts[7]) || null,
      acceleration: Number(parts[8]) || null,
      launch: Number(parts[9]) || null,
      braking: Number(parts[10]) || null,
      offroad: Number(parts[11]) || null,
      pi: Number(parts[12]) || null,
      country: COUNTRY_BY_CODE[String(parts[13] || "").trim().toLowerCase()] || ""
    };
    cars.set(car.id, car);
  }
  return [...cars.values()].filter(car => (
    !excludedWikiIds.has(car.id) && !/\(\s*initial\s*drive\s*\)$/i.test(car.variantName)
  ));
}

function normalizeName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(\d{4}\)/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bcoup\b/g, "coupe")
    .replace(/srt\s+10/g, "srt10")
    .replace(/190\s+e\b/g, "190e")
    .trim();
}


function baseVariantName(name) {
  return String(name || "")
    .replace(/\s+'[^']+'\s*$/g, "")
    .replace(/\s+(?:Forza Edition|Welcome Pack|Preorder Car)$/i, "")
    .trim();
}

function inferMake(name, cars) {
  const normalizedName = normalizeName(name);
  const knownMakes = [...new Set(cars.map(item => item.make).filter(Boolean))]
    .sort((left, right) => right.length - left.length);
  const matched = knownMakes.find(make => normalizedName.startsWith(normalizeName(make)));
  return matched || String(name || "").split(/\s+/)[0] || "";
}

function findComparableCar(wiki, cars) {
  const target = normalizeName(baseVariantName(wiki.variantName));
  return cars.find(item => {
    const year = Number(item.year || String(item.fullName || "").match(/^\d{4}/)?.[0]);
    const name = item.vehicle || String(item.fullName || "").replace(/^\d{4}\s+/, "");
    return year === wiki.year && normalizeName(baseVariantName(name)) === target;
  });
}

function createDatabaseCar(wiki, cars) {
  const comparable = findComparableCar(wiki, cars);
  const fullName = `${wiki.year} ${wiki.variantName}`;
  const group = groupForPi(wiki.pi);
  return {
    id: wiki.id,
    catalogId: wiki.id,
    vehicle: wiki.variantName,
    fullName,
    year: wiki.year,
    sourceYear: wiki.year,
    make: comparable?.make || inferMake(wiki.variantName, cars),
    country: comparable?.country || wiki.country,
    carType: comparable?.carType || "",
    carClass: wiki.pi ? `${wiki.pi} ${group}` : "",
    rarity: wiki.rarity,
    drivetrain: comparable?.drivetrain || "",
    collection: wiki.collection,
    addOns: "",
    origin: wiki.collection,
    value: Number.isFinite(wiki.price) ? wiki.price : null,
    basePrice: Number.isFinite(wiki.price) ? wiki.price : null,
    speed: wiki.speed,
    handling: wiki.handling,
    acceleration: wiki.acceleration,
    launch: wiki.launch,
    braking: wiki.braking,
    offroad: wiki.offroad,
    group,
    pi: wiki.pi,
    seasonalEvents: [],
    index: cars.length
  };
}

async function main() {
  const response = await fetch(wikiApi, { headers: { "User-Agent": "FH6-Car-Collection/1.0" } });
  if (!response.ok) throw new Error(`Wiki API request failed: ${response.status}`);
  const payload = await response.json();
  const wikitext = payload?.parse?.wikitext;
  if (!wikitext) throw new Error("Wiki page source is empty.");

  const database = readCarDatabase();
  const carIndex = getCarIndex(database);
  const wikiCars = parseWikiCars(wikitext);
  const wikiById = new Map(wikiCars.map(car => [car.id, car]));
  const wikiByNormalized = new Map(wikiCars.map(car => [`${car.year}|${normalizeName(car.variantName)}`, car]));
  const wikiByName = new Map();
  wikiCars.forEach(car => {
    const name = normalizeName(car.variantName);
    const matches = wikiByName.get(name) || [];
    matches.push(car);
    wikiByName.set(name, matches);
  });
  const matchedWikiIds = new Set();
  const changes = [];
  const unmatchedReference = [];
  const addedVehicles = [];

  database.cars.forEach(item => {
    const id = item.catalogId;
    const year = Number(item.year || String(item.fullName || "").match(/^\d{4}/)?.[0]);
    const withoutYear = item.vehicle || String(item.fullName || "").replace(/^\d{4}\s+/, "");
    const normalizedName = normalizeName(withoutYear);
    const nameMatches = wikiByName.get(normalizedName) || [];
    const override = referenceWikiOverrides[id];
    const wiki = (override ? wikiById.get(override) : null) || wikiById.get(id) || wikiByNormalized.get(`${year}|${normalizedName}`) || (nameMatches.length === 1 ? nameMatches[0] : null);
    if (wiki) {
      matchedWikiIds.add(wiki.id);
      if (item.collection !== wiki.collection || item.addOns) {
        changes.push({ id, before: [item.collection, item.addOns].filter(Boolean).join(", "), after: wiki.collection });
      }
      item.collection = wiki.collection;
      item.addOns = "";
      item.value = Number.isFinite(wiki.price) ? wiki.price : null;
    } else {
      unmatchedReference.push({ id, carName: item.fullName });
    }
  });

  wikiCars.filter(car => !matchedWikiIds.has(car.id)).forEach(wiki => {
    if (!carIndex.has(wiki.id)) {
      const car = createDatabaseCar(wiki, database.cars);
      database.cars.push(car);
      carIndex.set(wiki.id, car);
      addedVehicles.push({ id: wiki.id, carName: car.fullName });
    }
    matchedWikiIds.add(wiki.id);
  });

  applyCuratedCollections(database);

  const unmatchedWiki = wikiCars
    .filter(car => !matchedWikiIds.has(car.id))
    .map(({ id, name, year, collection }) => ({ id, name, year, collection }));

  database.cars.forEach((car, index) => { car.index = index; });
  writeCarDatabase(database);
  fs.writeFileSync(auditFile, `${JSON.stringify({
    source: wikiUrl,
    syncedAt: new Date().toISOString(),
    wikiCars: wikiCars.length,
    databaseCars: database.cars.length,
    matched: matchedWikiIds.size,
    changed: changes.length,
    addedVehicles,
    unmatchedReference,
    unmatchedWiki,
    changes
  }, null, 2)}\n`);

  console.log(JSON.stringify({
    wikiCars: wikiCars.length,
    databaseCars: database.cars.length,
    matched: matchedWikiIds.size,
    changed: changes.length,
    addedVehicles: addedVehicles.length,
    unmatchedReference: unmatchedReference.length,
    unmatchedWiki: unmatchedWiki.length
  }, null, 2));
}

async function applyCuratedOnly() {
  const database = readCarDatabase();
  const changed = applyCuratedCollections(database);
  writeCarDatabase(database);
  console.log(JSON.stringify({ databaseCars: database.cars.length, changed }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const command = process.argv.includes("--apply-curated-only") ? applyCuratedOnly : main;
  command().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

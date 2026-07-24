import { readCarDatabase, writeCarDatabase } from "./car-database.js";
const sourceUrl = "https://www.forzahorizon6tools.com/cars";
const pageCount = 26;

const drivetrainOverrides = {
  "2022-wuling-hongguang-mini-ev": "RWD",
  "2016-toyota-land-cruiser-arctic-trucks-at37": "AWD",
  "1984-honda-civic-crx-mugen": "FWD",
  "1996-toyota-starlet-glanza-v": "FWD",
  "1991-honda-cr-x-sir": "FWD",
  "1969-ford-mustang-boss-302": "RWD",
  "2014-mercedes-benz-g-63-amg-6x6": "AWD",
  "2010-nissan-370z": "RWD",
  "1965-shelby-cobra-427-s-c": "RWD",
  "1993-toyota-1-t100-baja-truck": "RWD",
  "2001-ford-4-ford-focus-rs": "AWD",
  "1967-ferrari-24-ferrari-spa-330-p4": "RWD",
  "2013-toyota-86-stories": "RWD",
  "1968-ford-mustang-gt-2-2-fastback-forza-edition": "RWD",
  "2004-maserati-mc12": "RWD",
  "2002-ferrari-enzo-ferrari": "RWD",
  "2019-porsche-911-gt3-rs": "RWD",
  "2021-mclaren-620r": "RWD",
  "2022-lamborghini-aventador-lp-780-4-ultimae": "AWD",
  "2019-porsche-70-porsche-motorsport-935": "RWD",
  "2021-mercedes-amg-mercedes-amg-one": "AWD",
  "1962-peel-p50-trolli-edition": "RWD",
  "2021-rj-anderson-37-polaris-rzr-pro-4-truck": "AWD",
  "1994-subaru-vivio-rx-r-forza-edition": "AWD",
  "1967-ferrari-275-gtb4-spider": "RWD",
  "2019-jimco-240-fastball-racing-class-6100-spec-trophy-truck": "RWD",
  "1984-audi-sport-quattro": "AWD",
  "2013-deberti-jeep-wrangler-unlimited": "AWD",
  "2022-lamborghini-huracan-sterrato": "AWD",
  "2006-formula-drift-43-dodge-viper-srt-10-acr": "RWD",
  "2017-mercedes-amg-gt-r": "RWD",
  "2020-mercedes-amg-gt-black-series": "AWD",
  "2013-wuling-sunshine-s-forza-edition": "RWD",
  "2017-abarth-124-spider": "RWD",
  "2003-aston-martin-db7-gt": "RWD",
  "1984-de-tomaso-pantera-gt5": "RWD",
  "1972-honda-z-gt": "FWD",
  "2024-lamborghini-temerario": "AWD",
  "2022-lamborghini-huracan-evo-spyder": "AWD",
  "1982-lancia-037-stradale": "RWD",
  "1972-nissan-patrol": "AWD",
  "2024-toyota-prius-prime-xse-premium": "FWD"
};

function decodeHtml(value) {
  return String(value || "")
    .replace(/&middot;/g, "·")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, "\"")
    .replace(/&amp;/g, "&")
    .replace(/&eacute;/g, "é")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function normalizeName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bcoup\b/g, "coupe")
    .replace(/srt\s+10/g, "srt10")
    .replace(/190\s+e\b/g, "190e")
    .trim();
}

function parseCars(html) {
  const cars = [];
  const cardPattern = /<a href="\/cars\/([^"]+)"[^>]*class="card-fh6[^>]*>[\s\S]*?<span[^>]*class-[A-Z0-9]+[^>]*>([A-Z0-9]+)\s+(\d+)<\/span>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g;
  for (const match of html.matchAll(cardPattern)) {
    const meta = decodeHtml(match[5]).split("·").map(part => part.trim());
    const year = Number((meta[0] || "").replace(/,/g, ""));
    const drivetrain = meta.at(-1)?.toUpperCase();
    if (!Number.isFinite(year) || !["FWD", "RWD", "AWD", "-"].includes(drivetrain)) continue;
    cars.push({
      slug: match[1],
      group: match[2],
      pi: Number(match[3]),
      name: decodeHtml(match[4]),
      year,
      drivetrain
    });
  }
  return cars;
}

async function loadSourceCars() {
  const pages = await Promise.all(Array.from({ length: pageCount }, async (_, index) => {
    const page = index + 1;
    const response = await fetch(`${sourceUrl}?page=${page}`, {
      headers: { "User-Agent": "FH6-Car-Collection/1.0" }
    });
    if (!response.ok) throw new Error(`Drivetrain source page ${page} failed: ${response.status}`);
    return parseCars(await response.text());
  }));
  return pages.flat();
}

function getYear(item) {
  return Number(item.year || String(item.fullName || "").match(/^\d{4}/)?.[0]);
}

function getName(item) {
  return String(item.vehicle || item.fullName || "").replace(/^\d{4}\s+/, "");
}

function getPi(item) {
  return Number(item.pi || String(item.carClass || "").match(/\d+/)?.[0]);
}

async function main() {
  const database = readCarDatabase();
  const sourceCars = await loadSourceCars();
  const byName = new Map();
  const byYearPi = new Map();

  sourceCars.forEach(car => {
    const nameKey = `${car.year}|${normalizeName(car.name)}`;
    if (!byName.has(nameKey)) byName.set(nameKey, []);
    byName.get(nameKey).push(car);

    const piKey = `${car.year}|${car.pi}`;
    if (!byYearPi.has(piKey)) byYearPi.set(piKey, []);
    byYearPi.get(piKey).push(car);
  });

  const stats = { sourceCars: sourceCars.length, exact: 0, yearPi: 0, overridden: 0 };
  const unresolved = [];

  database.cars.forEach(item => {
    const id = item.catalogId;
    const year = getYear(item);
    const exact = byName.get(`${year}|${normalizeName(getName(item))}`) || [];
    const yearPi = byYearPi.get(`${year}|${getPi(item)}`) || [];
    let drivetrain = exact.length === 1 ? exact[0].drivetrain : "";
    if (drivetrain && drivetrain !== "-") stats.exact += 1;
    else if (yearPi.length === 1 && yearPi[0].drivetrain !== "-") {
      drivetrain = yearPi[0].drivetrain;
      stats.yearPi += 1;
    }

    if (drivetrainOverrides[id] || drivetrainOverrides[item.id]) {
      drivetrain = drivetrainOverrides[id] || drivetrainOverrides[item.id];
      stats.overridden += 1;
    }

    if (!["FWD", "RWD", "AWD"].includes(drivetrain)) {
      unresolved.push({ id, carName: item.fullName, exact: exact.length, yearPi: yearPi.length });
      return;
    }
    item.drivetrain = drivetrain;
  });

  if (unresolved.length) {
    console.error(JSON.stringify({ ...stats, unresolved }, null, 2));
    throw new Error(`${unresolved.length} cars have no drivetrain; reference file was not changed.`);
  }

  writeCarDatabase(database);
  console.log(JSON.stringify({ ...stats, written: database.cars.length }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

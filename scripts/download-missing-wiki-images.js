import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readCarDatabase } from "./car-database.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(root, "images", "cars");
const manifestFile = path.join(outputDir, "manifest.json");
const sourcesFile = path.join(root, "data", "image-sources.json");
const wikiApi = "https://forza.fandom.com/api.php";

const forcedSources = {
  "2021-alfa-romeo-giulia-gtam": {
    source: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/2022_Alfa_Romeo_Giulia_GTAM_V6_BiTurbo_Autl.jpg/1920px-2022_Alfa_Romeo_Giulia_GTAM_V6_BiTurbo_Autl.jpg",
    page: "https://commons.wikimedia.org/wiki/File:2022_Alfa_Romeo_Giulia_GTAM_V6_BiTurbo_Autl.jpg",
    license: "CC BY-SA 4.0",
    credit: "Calreyn88"
  },
  "1990-alfa-romeo-se-048sp": {
    source: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e3/Alfa_Romeo_SE_048.jpg/1920px-Alfa_Romeo_SE_048.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Alfa_Romeo_SE_048.jpg",
    license: "CC BY-SA 3.0",
    credit: "Roberto Motta"
  },
  "2019-casey-currie-motorsports-4402-ultra-4-trophy-jeep": {
    source: "https://static.wikia.nocookie.net/forzamotorsport/images/4/43/FH6_Casey_Currie_Motorsports_4402_Ultra_4_Trophy_Jeep.png/revision/latest?cb=20260516173005",
    page: "https://forza.fandom.com/wiki/Casey_Currie_Motorsports_%234402_Ultra_4_%27Trophy_Jeep%27"
  },
  "1967-ferrari-275-gtb4-spider": {
    source: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/1967.Ferrari.275.GTB-4.NART.Spyder.jpg/1920px-1967.Ferrari.275.GTB-4.NART.Spyder.jpg",
    page: "https://commons.wikimedia.org/wiki/File:1967.Ferrari.275.GTB-4.NART.Spyder.jpg",
    license: "CC BY-SA 3.0",
    credit: "Marcusmv3"
  },
  "2025-ferrari-f80": {
    source: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/00/Ferrari_F80.jpg/1920px-Ferrari_F80.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Ferrari_F80.jpg",
    license: "CC BY 4.0",
    credit: "Asgaw"
  },
  "2020-ford-2069-ford-performance-bronco-r": {
    source: "https://static.wikia.nocookie.net/forzamotorsport/images/f/fa/FH6_Ford_2069_Ford_Performance_Bronco_R.png/revision/latest?cb=20260516173921",
    page: "https://forza.fandom.com/wiki/Ford_%232069_Ford_Performance_Bronco_R"
  },
  "2004-honda-52-evasive-motorsports-s2000-wtac": {
    source: "https://static.wikia.nocookie.net/forzamotorsport/images/e/ef/FH6_Honda_52_Evasive_Motorsports_S2000_WTAC.png/revision/latest?cb=20260516174748",
    page: "https://forza.fandom.com/wiki/Honda_%2352_Evasive_Motorsports_S2000_WTAC"
  },
  "1989-nissan-silvia-k-s": {
    source: "https://static.wikia.nocookie.net/forzamotorsport/images/3/3f/FH6_Nissan_Silvia_K%27s_1989.png/revision/latest?cb=20260516180639",
    page: "https://forza.fandom.com/wiki/Nissan_Silvia_K%27s_(1989)"
  }
};

function extensionFor(type, url) {
  if (/webp/i.test(type)) return "webp";
  if (/jpe?g/i.test(type)) return "jpg";
  if (/png/i.test(type)) return "png";
  const match = String(url).match(/\.(png|jpe?g|webp)(?:\/|\?|$)/i);
  return match ? match[1].replace(/jpeg/i, "jpg").toLowerCase() : "jpg";
}

function existingImageIds() {
  return new Set(fs.readdirSync(outputDir)
    .filter(file => /\.(png|jpe?g|webp)$/i.test(file))
    .map(file => file.replace(/\.[^.]+$/, "")));
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] || "" : "";
}

const refreshIds = new Set(optionValue("--refresh-ids").split(",").map(value => value.trim()).filter(Boolean));

function isUsablePageImage(source) {
  return source && !/(Missing[_ ]Car|Image[_ ]not[_ ]available|Icon[_ ]Make|MainLogo|Promo\.)/i.test(source);
}

function wait(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function fetchImage(source) {
  let response;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetch(source, {
      headers: {
        "User-Agent": "FH6-Car-Collection/1.0 (personal collection tracker)",
        "Referer": source.includes("wikimedia.org")
          ? "https://commons.wikimedia.org/"
          : "https://forza.fandom.com/"
      }
    });
    if (response.status !== 429) return response;
    await wait((attempt + 1) * 2000);
  }
  return response;
}

function readCars() {
  return readCarDatabase().cars;
}

async function getPageImage(title) {
  const url = new URL(wikiApi);
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    redirects: "1",
    prop: "pageimages",
    piprop: "thumbnail|original",
    pithumbsize: "1200",
    titles: title,
    origin: "*"
  });
  const response = await fetch(url, { headers: { "User-Agent": "FH6-Car-Collection/1.0" } });
  if (!response.ok) return "";
  const payload = await response.json();
  const page = payload?.query?.pages?.[0];
  return page?.original?.source || page?.thumbnail?.source || "";
}

async function main() {
  const sources = fs.existsSync(sourcesFile) ? JSON.parse(fs.readFileSync(sourcesFile, "utf8")) : {};
  const existing = existingImageIds();
  const missing = readCars().filter(car => !existing.has(car.id) || refreshIds.has(car.id));
  let recovered = 0;

  console.log(`Wiki image fallback: ${missing.length} missing`);
  for (const [index, car] of missing.entries()) {
    const title = String(car.fullName || `${car.year} ${car.vehicle}`).replace(/^\d{4}\s+/, "");
    try {
      const forced = refreshIds.has(car.id) ? null : forcedSources[car.id];
      const source = forced?.source || await getPageImage(title);
      if (!forced && !isUsablePageImage(source)) {
        console.log(`[${index + 1}/${missing.length}] MISS ${car.id} no page image`);
        continue;
      }
      const response = await fetchImage(source);
      const type = response.headers.get("content-type") || "";
      if (!response.ok || !type.startsWith("image/")) {
        console.log(`[${index + 1}/${missing.length}] MISS ${car.id} status=${response.status}`);
        continue;
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length < 1024) continue;
      const extension = extensionFor(type, source);
      fs.writeFileSync(path.join(outputDir, `${car.id}.${extension}`), body);
      sources[car.id] = forced || {
        source,
        page: `https://forza.fandom.com/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`
      };
      recovered += 1;
      console.log(`[${index + 1}/${missing.length}] OK ${car.id} ${Math.round(body.length / 1024)}KB`);
    } catch (error) {
      console.log(`[${index + 1}/${missing.length}] ERR ${car.id} ${error.message}`);
    }
  }

  const manifest = fs.readdirSync(outputDir).filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
  fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(sourcesFile, `${JSON.stringify(sources, null, 2)}\n`);
  console.log(`Done: recovered=${recovered}, remaining=${missing.length - recovered}, manifest=${manifest.length}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

import fs from "node:fs";
import path from "node:path";
import { readCarDatabase } from "./car-database.js";

const OUT_DIR = path.join("images", "cars");
const MANIFEST_FILE = path.join(OUT_DIR, "manifest.json");
const BASE_URL = "https://www.forzafire.com/images/base/cars";
const HOME_URL = "https://www.forzafire.com/";
const CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const DELAY_MS = 3500;
const BATCH_SIZE = 20;
const BATCH_SLEEP_MS = 60000;
const BLOCK_SLEEP_MS = 120000;

function readCars() {
  return readCarDatabase().cars.map((car, rowIndex) => ({ ...car, rowNumber: rowIndex + 1 }));
}

function isValidImage(filePath) {
  return fs.existsSync(filePath) && fs.statSync(filePath).size > 1024;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function updateManifest(cars) {
  const files = cars
    .map(car => `${car.id}.png`)
    .filter(fileName => isValidImage(path.join(OUT_DIR, fileName)));
  fs.writeFileSync(MANIFEST_FILE, `${JSON.stringify(files, null, 2)}\n`);
  return files.length;
}

const REQUEST_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
  "Referer": HOME_URL
};

async function refreshSession() {
  await fetch(HOME_URL, { headers: REQUEST_HEADERS, redirect: "follow" }).catch(() => null);
}

async function fetchImage(car, filePath) {
  const url = `${BASE_URL}/${car.id}.png`;
  const response = await fetch(url, { headers: REQUEST_HEADERS, redirect: "follow" });
  const status = response.status;
  const type = String(response.headers.get("content-type") || "");

  if (!response.ok || !type.startsWith("image/")) {
    return { ok: false, status, type };
  }

  const body = Buffer.from(await response.arrayBuffer());
  if (body.length <= 1024) {
    return { ok: false, status, type, bytes: body.length };
  }

  fs.writeFileSync(filePath, body);
  return { ok: true, status, type, bytes: body.length };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cars = readCars();
  const missing = cars.filter(car => !isValidImage(path.join(OUT_DIR, `${car.id}.png`)));
  let recovered = 0;
  let failed = 0;

  console.log(`Missing images to retry: ${missing.length}`);

  await refreshSession();

  for (let index = 0; index < missing.length; index += 1) {
    const car = missing[index];
    const filePath = path.join(OUT_DIR, `${car.id}.png`);

    try {
      let result = await fetchImage(car, filePath);

      if ([202, 403].includes(result.status)) {
        console.log(`[${index + 1}/${missing.length}] BLOCK ${car.id} status=${result.status}; waiting ${Math.round(BLOCK_SLEEP_MS / 1000)}s`);
        await sleep(BLOCK_SLEEP_MS);
        await refreshSession();
        result = await fetchImage(car, filePath);
      }

      if (result.ok) {
        recovered += 1;
        console.log(`[${index + 1}/${missing.length}] OK ${car.id} ${Math.round(result.bytes / 1024)}KB`);
      } else {
        failed += 1;
        console.log(`[${index + 1}/${missing.length}] MISS ${car.id} status=${result.status} type=${result.type || "-"}`);
      }
    } catch (error) {
      try {
        await refreshSession();
        const result = await fetchImage(car, filePath);
        if (result.ok) {
          recovered += 1;
          console.log(`[${index + 1}/${missing.length}] OK ${car.id} ${Math.round(result.bytes / 1024)}KB`);
        } else {
          failed += 1;
          console.log(`[${index + 1}/${missing.length}] MISS ${car.id} status=${result.status} type=${result.type || "-"}`);
        }
      } catch (retryError) {
        failed += 1;
        console.log(`[${index + 1}/${missing.length}] ERR ${car.id} ${retryError.message}`);
      }
    }

    const manifestCount = updateManifest(cars);
    await sleep(DELAY_MS);

    if ((index + 1) % BATCH_SIZE === 0) {
      console.log(`Progress: ${index + 1}/${missing.length}, recovered=${recovered}, failed=${failed}, manifest=${manifestCount}`);
      console.log(`Cooling down for ${Math.round(BATCH_SLEEP_MS / 1000)}s...`);
      await sleep(BATCH_SLEEP_MS);
      await refreshSession();
    }
  }

  const manifestCount = updateManifest(cars);
  console.log(`Done retry: missing=${missing.length}, recovered=${recovered}, failed=${failed}, manifest=${manifestCount}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

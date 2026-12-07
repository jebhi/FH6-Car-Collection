import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { readCarDatabase } from "./car-database.js";

const require = createRequire(import.meta.url);
const { chromium } = require("C:/Users/john/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core");

const OUT_DIR = path.join("images", "cars");
const MANIFEST_FILE = path.join(OUT_DIR, "manifest.json");
const BASE_URL = "https://www.forzafire.com/images/base/cars";
const HOME_URL = "https://www.forzafire.com/";
const CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const DELAY_MS = 2400;
const BATCH_SIZE = 25;
const BATCH_SLEEP_MS = 45000;
const BLOCK_SLEEP_MS = 90000;

function readCars() {
  return readCarDatabase().cars;
}

function isValidImage(filePath) {
  return fs.existsSync(filePath) && fs.statSync(filePath).size > 1024;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function refreshSession(page) {
  await page.goto(HOME_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(4000);
}

function updateManifest(cars) {
  const files = cars
    .map(car => `${car.id}.png`)
    .filter(fileName => isValidImage(path.join(OUT_DIR, fileName)));
  fs.writeFileSync(MANIFEST_FILE, `${JSON.stringify(files, null, 2)}\n`);
  return files.length;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cars = readCars();
  const total = cars.length;
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH
  });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
  });

  console.log("Opening ForzaFire session...");
  await refreshSession(page);

  for (let index = 0; index < cars.length; index += 1) {
    const car = cars[index];
    const fileName = `${car.id}.png`;
    const filePath = path.join(OUT_DIR, fileName);

    if (isValidImage(filePath)) {
      skipped += 1;
    } else {
      const url = `${BASE_URL}/${fileName}`;
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
        if (response && response.status() === 403) {
          console.log(`[${index + 1}/${total}] BLOCK ${car.id}; waiting ${Math.round(BLOCK_SLEEP_MS / 1000)}s`);
          await sleep(BLOCK_SLEEP_MS);
          await refreshSession(page);
          const retry = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
          if (!retry || !retry.ok() || !String(retry.headers()["content-type"] || "").startsWith("image/")) {
            failed += 1;
            console.log(`[${index + 1}/${total}] MISS ${car.id} status=${retry ? retry.status() : "none"}`);
          } else {
            const body = await retry.body();
            fs.writeFileSync(filePath, body);
            downloaded += 1;
            console.log(`[${index + 1}/${total}] OK ${car.id} ${Math.round(body.length / 1024)}KB`);
          }
        } else if (!response || !response.ok() || !String(response.headers()["content-type"] || "").startsWith("image/")) {
          failed += 1;
          console.log(`[${index + 1}/${total}] MISS ${car.id} status=${response ? response.status() : "none"}`);
        } else {
          const body = await response.body();
          if (body.length <= 1024) {
            failed += 1;
            console.log(`[${index + 1}/${total}] EMPTY ${car.id}`);
          } else {
            fs.writeFileSync(filePath, body);
            downloaded += 1;
            console.log(`[${index + 1}/${total}] OK ${car.id} ${Math.round(body.length / 1024)}KB`);
          }
        }
        updateManifest(cars);
      } catch (error) {
        failed += 1;
        console.log(`[${index + 1}/${total}] ERR ${car.id} ${error.message}`);
      }
      await sleep(DELAY_MS);
    }

    if ((index + 1) % BATCH_SIZE === 0) {
      const manifestCount = updateManifest(cars);
      console.log(`Progress: ${index + 1}/${total}, downloaded=${downloaded}, skipped=${skipped}, failed=${failed}, manifest=${manifestCount}`);
      console.log(`Cooling down for ${Math.round(BATCH_SLEEP_MS / 1000)}s...`);
      await sleep(BATCH_SLEEP_MS);
      await refreshSession(page);
    }
  }

  const manifestCount = updateManifest(cars);
  await browser.close();
  console.log(`Done: total=${total}, downloaded=${downloaded}, skipped=${skipped}, failed=${failed}, manifest=${manifestCount}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

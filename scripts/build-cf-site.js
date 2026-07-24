import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist-cf-catalog-mine");

const rootFiles = [
  "index.html",
  "stats.html",
  "car-detail.html",
  "styles.css",
  "app.js",
  "stats.js",
  "car-detail.js",
  "speech.js",
  "site.js",
  "collection.json"
];

await mkdir(path.join(output, "data"), { recursive: true });
await mkdir(path.join(output, "images"), { recursive: true });
await mkdir(path.join(output, "audio", "tts"), { recursive: true });
await Promise.all(rootFiles.map(file => cp(path.join(root, file), path.join(output, file))));
await Promise.all([
  cp(path.join(root, "public-site", "_headers"), path.join(output, "_headers")),
  cp(path.join(root, "data", "cars.json"), path.join(output, "data", "cars.json")),
  cp(path.join(root, "images", "placeholder-car.svg"), path.join(output, "images", "placeholder-car.svg")),
  cp(path.join(root, "audio", "tts", "manifest.json"), path.join(output, "audio", "tts", "manifest.json"))
]);
await cp(path.join(root, "images", "cars"), path.join(output, "images", "cars"), { recursive: true });

function replaceRequired(value, search, replacement, label) {
  if (!value.includes(search)) throw new Error(`Cloudflare build failed: ${label} was not found.`);
  return value.replace(search, replacement);
}

for (const file of ["index.html", "stats.html", "car-detail.html"]) {
  const filePath = path.join(output, file);
  let html = await readFile(filePath, "utf8");
  html = replaceRequired(html, '    <script src="collection-sync.js"></script>\n', "", `${file} collection sync script`);
  await writeFile(filePath, html, "utf8");
}

const publicIndexPath = path.join(output, "index.html");
let publicIndex = await readFile(publicIndexPath, "utf8");
publicIndex = replaceRequired(publicIndex, "<title>FH6 汽车收藏</title>", "<title>FH6 车辆查询</title>", "catalog title");
publicIndex = replaceRequired(publicIndex, "<h1>汽车收藏</h1>", "<h1>车辆查询</h1>", "catalog heading");
await writeFile(publicIndexPath, publicIndex, "utf8");

const siteScriptPath = path.join(output, "site.js");
let siteScript = await readFile(siteScriptPath, "utf8");
const navigationStart = siteScript.indexOf("    const items = [", siteScript.indexOf("function injectBottomNavigation"));
const navigationEnd = siteScript.indexOf("    ];", navigationStart);
if (navigationStart < 0 || navigationEnd < 0) {
  throw new Error("Cloudflare navigation build failed: navigation configuration was not found.");
}

const publicNavigation = `    const items = [
      {
        key: "catalog",
        href: "index.html",
        label: "车辆查询",
        pages: ["index.html", "car-detail.html", ""]
      },
      {
        key: "mine",
        href: "stats.html",
        label: "我的",
        pages: ["stats.html"]
      }
    ];`;

siteScript = `${siteScript.slice(0, navigationStart)}${publicNavigation}${siteScript.slice(navigationEnd + 6)}`;
siteScript = replaceRequired(
  siteScript,
  '    nav.style.setProperty("--active-offset", `${activeIndex * 100}%`);',
  '    nav.style.setProperty("--active-offset", `${activeIndex * 100}%`);\n    nav.style.gridTemplateColumns = `repeat(${items.length}, minmax(0, 1fr))`;',
  "navigation columns"
);
siteScript = replaceRequired(
  siteScript,
  '    const tabViews = createPersistentTabViews(items, items[activeIndex].key);',
  '    nav.querySelector(".bottom-nav-indicator").style.width = `calc(100% / ${items.length})`;\n    const tabViews = createPersistentTabViews(items, items[activeIndex].key);',
  "navigation indicator"
);
await writeFile(siteScriptPath, siteScript, "utf8");

const database = JSON.parse(await readFile(path.join(output, "data", "cars.json"), "utf8"));
if (!Array.isArray(database?.cars) || database.cars.length !== 627) {
  throw new Error(`Cloudflare database validation failed: ${database?.cars?.length ?? 0} cars`);
}
if (/label:\s*["'](?:收藏|游戏)["']/.test(siteScript)) {
  throw new Error("Cloudflare navigation validation failed: an excluded navigation item remains.");
}

console.log(`FH6 Cloudflare build complete: ${database.cars.length} cars, vehicle search + mine.`);

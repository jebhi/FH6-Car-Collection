import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(process.env.FH6_CF_OUTPUT || path.join(root, "dist-cf-catalog-mine"));

const rootFiles = [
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
await cp(path.join(root, "images", "cars"), path.join(output, "images", "cars"), {
  recursive: true,
  filter: source => !/initial[-_ ]?drive/i.test(path.basename(source))
});

const publicAppSource = await readFile(path.join(output, "app.js"), "utf8");
const assetVersionMatch = publicAppSource.match(/const ASSET_VERSION = ["']([^"']+)["']/);
if (!assetVersionMatch) {
  throw new Error("Cloudflare build failed: ASSET_VERSION was not found in app.js.");
}
const assetVersion = assetVersionMatch[1];

function replaceRequired(value, search, replacement, label) {
  if (!value.includes(search)) throw new Error(`Cloudflare build failed: ${label} was not found.`);
  return value.replace(search, replacement);
}

function removeRequired(value, pattern, label) {
  const next = value.replace(pattern, "");
  if (next === value) throw new Error(`Cloudflare build failed: ${label} was not found.`);
  return next;
}

for (const file of ["index.html", "stats.html", "car-detail.html"]) {
  const filePath = path.join(output, file);
  let html = await readFile(filePath, "utf8");
  html = replaceRequired(html, '    <script src="collection-sync.js"></script>\n', "", `${file} collection sync script`);
  await writeFile(filePath, html, "utf8");
}

const publicStatsPath = path.join(output, "stats.html");
await writeFile(publicStatsPath, `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="refresh" content="0; url=index.html">
    <title>FH6 车辆查询</title>
  </head>
  <body><p><a href="index.html">返回车辆查询</a></p></body>
</html>
`, "utf8");

const publicIndexPath = path.join(output, "index.html");
let publicIndex = await readFile(publicIndexPath, "utf8");
publicIndex = replaceRequired(publicIndex, "<title>FH6 汽车收藏</title>", "<title>FH6 车辆查询</title>", "catalog title");
publicIndex = replaceRequired(publicIndex, "<h1>汽车收藏</h1>", "<h1>车辆查询</h1>", "catalog heading");
publicIndex = replaceRequired(publicIndex, "  <body>", '  <body class="cf-catalog-mode">', "catalog mode");
publicIndex = removeRequired(publicIndex, /\s*<div class="file-actions"[^>]*>[\s\S]*?<\/div>\s*/, "catalog collection actions");
publicIndex = removeRequired(publicIndex, /\s*<section class="collection-progress"[\s\S]*?<\/section>\s*/, "catalog collection progress");
publicIndex = removeRequired(publicIndex, /\s*<div class="field">\s*<span>收藏<\/span>[\s\S]*?<\/div>\s*/, "catalog collection filter");
publicIndex = removeRequired(publicIndex, /\s*<button class="button collection-select-all-button"[^>]*>[\s\S]*?<\/button>\s*/, "catalog collection select-all");
publicIndex = removeRequired(publicIndex, /\s*<div class="garage-value-toast"[\s\S]*?<\/div>\s*/, "catalog collection toast");
await writeFile(publicIndexPath, publicIndex, "utf8");

const publicDetailPath = path.join(output, "car-detail.html");
let publicDetail = await readFile(publicDetailPath, "utf8");
publicDetail = replaceRequired(publicDetail, "  <body>", '  <body class="cf-catalog-mode">', "detail mode");
publicDetail = publicDetail.replace(/styles\.css\?v=[^\"]+/g, `styles.css?v=${assetVersion}`);
publicDetail = publicDetail.replace(/car-detail\.js\?v=[^\"]+/g, `car-detail.js?v=${assetVersion}`);
if (!publicDetail.includes(`styles.css?v=${assetVersion}`) || !publicDetail.includes(`car-detail.js?v=${assetVersion}`)) {
  throw new Error("Cloudflare detail validation failed: detail assets were not versioned.");
}
await writeFile(publicDetailPath, publicDetail, "utf8");

for (const file of ["games.html", "guess.html", "make-game.html"]) {
  const filePath = path.join(output, file);
  let html = await readFile(filePath, "utf8");
  html = html.replace(/styles\.css\?v=[^\"]+/g, `styles.css?v=${assetVersion}`);
  html = html.replace(/site\.js\?v=[^\"]+/g, `site.js?v=${assetVersion}`);
  html = html.replace(/guess\.js\?v=[^\"]+/g, `guess.js?v=${assetVersion}`);
  html = html.replace(/make-game\.js\?v=[^\"]+/g, `make-game.js?v=${assetVersion}`);
  await writeFile(filePath, html, "utf8");
}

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
        key: "games",
        href: "games.html",
        label: "游戏",
        pages: ["games.html", "guess.html", "make-game.html"]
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

const publicAppPath = path.join(output, "app.js");
let publicApp = publicAppSource;
publicApp = removeRequired(
  publicApp,
  /\s*els\.downloadCollectionBtn\.addEventListener\("click", downloadCollection\);\s*/,
  "catalog download collection binding"
);
publicApp = removeRequired(
  publicApp,
  /\s*els\.selectAllOwnedBtn\.addEventListener\("click", toggleAllOwned\);\s*/,
  "catalog select-all collection binding"
);
publicApp = replaceRequired(
  publicApp,
  "function render() {\n  renderStats();\n",
  "function render() {\n",
  "catalog collection progress rendering"
);
await writeFile(publicAppPath, publicApp, "utf8");

const publicStylesPath = path.join(output, "styles.css");
const publicStyles = await readFile(publicStylesPath, "utf8");
await writeFile(publicStylesPath, `${publicStyles}

/* Cloudflare catalog mode: collection controls stay in the local GitHub edition. */
.cf-catalog-mode .file-actions[aria-label="收藏文件操作"],
.cf-catalog-mode .collection-progress,
.cf-catalog-mode .owned-toggle,
.cf-catalog-mode .owned-flag,
.cf-catalog-mode .garage-value-toast,
.cf-catalog-mode .collection-select-all-button,
.cf-catalog-mode .detail-owned-toggle,
.cf-catalog-mode #saveIntroBtn,
.cf-catalog-mode .detail-setups-card,
.cf-catalog-mode .detail-name-card,
.cf-catalog-mode .detail-intro-card {
  display: none !important;
}
`, "utf8");

const database = JSON.parse(await readFile(path.join(output, "data", "cars.json"), "utf8"));
if (!Array.isArray(database?.cars) || database.cars.length < 1) {
  throw new Error(`Cloudflare database validation failed: ${database?.cars?.length ?? 0} cars`);
}
if (/label:\s*["'](?:收藏|我的)["']/.test(siteScript)) {
  throw new Error("Cloudflare navigation validation failed: an excluded navigation item remains.");
}
if (/collection-progress|selectAllOwnedBtn|collection-select-all-button|file-actions/.test(publicIndex)) {
  throw new Error("Cloudflare catalog validation failed: collection controls remain in index.html.");
}
if (/downloadCollectionBtn\.addEventListener|selectAllOwnedBtn\.addEventListener|function render\(\)\s*\{\s*renderStats\(\);/.test(publicApp)) {
  throw new Error("Cloudflare catalog validation failed: collection bindings remain in app.js.");
}

console.log(`FH6 Cloudflare build complete: ${database.cars.length} cars, vehicle search + games.`);

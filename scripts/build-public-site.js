import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public-site");
const output = path.join(root, "dist-public");

const rootFiles = [
  "index.html",
  "games.html",
  "guess.html",
  "make-game.html",
  "car-detail.html",
  "styles.css",
  "app.js",
  "guess.js",
  "make-game.js",
  "car-detail.js",
  "speech.js"
];

await mkdir(path.join(output, "data"), { recursive: true });
await mkdir(path.join(output, "images"), { recursive: true });
await mkdir(path.join(output, "audio", "tts"), { recursive: true });
await Promise.all(rootFiles.map(file => cp(path.join(root, file), path.join(output, file))));
await Promise.all([
  cp(path.join(source, "_headers"), path.join(output, "_headers")),
  cp(path.join(root, "data", "cars.json"), path.join(output, "data", "cars.json")),
  cp(path.join(root, "images", "placeholder-car.svg"), path.join(output, "images", "placeholder-car.svg")),
  cp(path.join(root, "audio", "tts", "manifest.json"), path.join(output, "audio", "tts", "manifest.json"))
]);
await cp(path.join(root, "images", "cars"), path.join(output, "images", "cars"), { recursive: true });

function replaceRequired(value, search, replacement, label) {
  if (!value.includes(search)) throw new Error(`Public build failed: ${label} was not found.`);
  return value.replace(search, replacement);
}

function replaceSection(value, startMarker, endMarker, replacement, label) {
  const start = value.indexOf(startMarker);
  const end = value.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) throw new Error(`Public build failed: ${label} was not found.`);
  return `${value.slice(0, start)}${replacement}${value.slice(end)}`;
}

const publicIndexPath = path.join(output, "index.html");
let publicIndex = await readFile(publicIndexPath, "utf8");
publicIndex = replaceRequired(publicIndex, "<title>FH6 汽车收藏</title>", "<title>FH6 车辆图鉴</title>", "catalog page title");
publicIndex = replaceRequired(publicIndex, "  <body>", '  <body class="public-catalog-mode">', "catalog page mode");
publicIndex = replaceRequired(publicIndex, "<h1>汽车收藏</h1>", "<h1>车辆图鉴</h1>", "catalog heading");
publicIndex = replaceRequired(
  publicIndex,
  '        <div class="field">\n          <span>收藏</span>',
  '        <div class="field public-collection-control">\n          <span>收藏</span>',
  "collection filter control"
);
publicIndex = replaceRequired(publicIndex, '    <script src="collection-sync.js"></script>\n', "", "catalog collection sync script");
await writeFile(publicIndexPath, publicIndex, "utf8");

const publicDetailPath = path.join(output, "car-detail.html");
let publicDetail = await readFile(publicDetailPath, "utf8");
publicDetail = replaceRequired(publicDetail, "  <body>", '  <body class="public-catalog-mode">', "detail page mode");
publicDetail = replaceRequired(publicDetail, '    <script src="collection-sync.js"></script>\n', "", "detail collection sync script");
await writeFile(publicDetailPath, publicDetail, "utf8");

const publicStylesPath = path.join(output, "styles.css");
const publicStyles = await readFile(publicStylesPath, "utf8");
await writeFile(publicStylesPath, `${publicStyles}\n
/* Public catalog mode: collection state and personal editing stay in the local edition. */
.public-catalog-mode .file-actions[aria-label="收藏文件操作"],
.public-catalog-mode .collection-progress,
.public-catalog-mode .public-collection-control,
.public-catalog-mode .owned-toggle,
.public-catalog-mode .owned-flag,
.public-catalog-mode .garage-value-toast,
.public-catalog-mode #saveIntroBtn,
.public-catalog-mode .detail-owned-toggle,
.public-catalog-mode .detail-name-card,
.public-catalog-mode .detail-intro-card {
  display: none !important;
}
`, "utf8");

const publicAppPath = path.join(output, "app.js");
let publicApp = await readFile(publicAppPath, "utf8");
publicApp = replaceRequired(publicApp, '  { value: "owned-desc", label: "最近收藏" },\n', "", "recent collection sort");
publicApp = replaceRequired(publicApp, '  { value: "owned-asc", label: "最早收藏" }\n', "", "oldest collection sort");
publicApp = replaceSection(
  publicApp,
  "async function loadCollection() {",
  "function loadCollectionFromLocalStorage() {",
  "async function loadCollection() {\n  return createEmptyCollection();\n}\n\n",
  "catalog collection loader"
);
await writeFile(publicAppPath, publicApp, "utf8");

const publicCarDetailScriptPath = path.join(output, "car-detail.js");
let publicCarDetailScript = await readFile(publicCarDetailScriptPath, "utf8");
publicCarDetailScript = replaceRequired(
  publicCarDetailScript,
  '    { label: "收藏状态", value: saved.owned ? "已收藏" : "未收藏" }\n',
  "",
  "detail collection status"
);
publicCarDetailScript = replaceSection(
  publicCarDetailScript,
  "async function loadCollection() {",
  "function loadCollectionFromLocalStorage() {",
  "async function loadCollection() {\n  return createEmptyCollection();\n}\n\n",
  "detail collection loader"
);
await writeFile(publicCarDetailScriptPath, publicCarDetailScript, "utf8");

const siteScriptPath = path.join(root, "site.js");
const publicSiteScriptPath = path.join(output, "site.js");
const siteScript = await readFile(siteScriptPath, "utf8");
const navigationStart = siteScript.indexOf("    const items = [", siteScript.indexOf("function injectBottomNavigation"));
const navigationEnd = siteScript.indexOf("    ];", navigationStart);
if (navigationStart < 0 || navigationEnd < 0) {
  throw new Error("Public navigation build failed: navigation configuration was not found.");
}

const publicNavigation = `    const items = [
      {
        key: "catalog",
        href: "index.html",
        label: "车辆图鉴",
        pages: ["index.html", "car-detail.html", ""]
      },
      {
        key: "games",
        href: "games.html",
        label: "游戏",
        pages: ["games.html", "guess.html", "make-game.html"]
      }
    ];`;

let publicSiteScript = `${siteScript.slice(0, navigationStart)}${publicNavigation}${siteScript.slice(navigationEnd + 6)}`;
publicSiteScript = publicSiteScript.replace(
  "    nav.style.setProperty(\"--active-offset\", `${activeIndex * 100}%`);",
  "    nav.style.setProperty(\"--active-offset\", `${activeIndex * 100}%`);\n    nav.style.gridTemplateColumns = `repeat(${items.length}, minmax(0, 1fr))`;"
);
publicSiteScript = publicSiteScript.replace(
  "    const tabViews = createPersistentTabViews(items, items[activeIndex].key);",
  "    nav.querySelector(\".bottom-nav-indicator\").style.width = `calc(100% / ${items.length})`;\n    const tabViews = createPersistentTabViews(items, items[activeIndex].key);"
);
await writeFile(publicSiteScriptPath, publicSiteScript, "utf8");

const database = JSON.parse(await readFile(path.join(output, "data", "cars.json"), "utf8"));
if (!Array.isArray(database?.cars) || database.cars.length !== 627) {
  throw new Error(`Public database validation failed: ${database?.cars?.length ?? 0} cars`);
}

if (/label:\s*["'](?:收藏|我的)["']/.test(publicSiteScript)) {
  throw new Error("Public navigation validation failed: private navigation item remains.");
}

console.log(`FH6 public site build complete: ${database.cars.length} cars, original UI with catalog + games navigation.`);

const STATS_CAR_DATABASE_FILE = "./data/cars.json";
const STATS_COLLECTION_FILE = "./collection.json";
const STATS_ASSET_VERSION = "20260719a";
const STATS_LOCAL_COLLECTION_KEY = "fh6carlist.collection";

const els = {};
const statsState = { cars: [], collection: null };

document.addEventListener("DOMContentLoaded", initStats);

async function initStats() {
  cacheStatsElements();
  try {
    const [cars, collection] = await Promise.all([loadStatsCars(), loadStatsCollection()]);
    statsState.cars = cars;
    statsState.collection = collection;
    renderStatistics(cars, collection);
    setStatsStatus(`已统计 ${getStatsEligibleCars(cars).length} 辆车。`, "ok");
    window.dispatchEvent(new CustomEvent("fh6:page-ready"));
  } catch (error) {
    console.error(error);
    setStatsStatus(error.message || "统计数据加载失败。", "error");
  }
  window.addEventListener("fh6:settings-change", () => {
    if (statsState.collection) {
      renderStatistics(statsState.cars, statsState.collection);
      setStatsStatus(`已统计 ${getStatsEligibleCars(statsState.cars).length} 辆车。`, "ok");
    }
  });
  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || event.data?.type !== "fh6:tab-activated") return;
    refreshStatsCollection();
  });
  window.addEventListener("fh6:collection-remote", event => {
    const remote = event.detail?.collection;
    if (!remote || !statsState.collection || !window.fh6CollectionSync) return;
    statsState.collection = normalizeStatsCollection(window.fh6CollectionSync.mergeCollections(statsState.collection, remote));
    renderStatistics(statsState.cars, statsState.collection);
    saveStatsLocalCollection(statsState.collection);
  });
}

async function refreshStatsCollection() {
  try {
    statsState.collection = await loadStatsCollection();
    renderStatistics(statsState.cars, statsState.collection);
  } catch (error) {
    console.error(error);
  }
}

function cacheStatsElements() {
  els.statusStrip = document.querySelector(".status-strip");
  els.statusText = document.getElementById("statusText");
  els.garageValue = document.getElementById("garageValue");
  els.garageValueSummary = document.getElementById("garageValueSummary");
  els.ownedCars = document.getElementById("ownedCars");
  els.completionRate = document.getElementById("completionRate");
  els.topCarsList = document.getElementById("topCarsList");
  els.makeValueList = document.getElementById("makeValueList");
}

async function loadStatsCars() {
  const response = await fetch(`${STATS_CAR_DATABASE_FILE}?v=${STATS_ASSET_VERSION}`, { cache: "force-cache" });
  if (!response.ok) throw new Error("无法读取车辆价值数据。");
  const database = await response.json();
  if (!Array.isArray(database?.cars)) throw new Error("车辆数据库格式无效。");

  return database.cars.map(car => {
    const source = [car.collection, car.addOns].filter(Boolean).join(", ") || car.origin || "";
    return {
      id: car.id,
      name: car.fullName || `${car.year || ""} ${car.vehicle || ""}`.trim(),
      make: car.make || "未知车厂",
      rarity: car.rarity || "UNKNOWN",
      value: Number.isFinite(car.value) ? car.value : car.basePrice,
      source,
      collaboration: /Partnership DLC|Promotional/i.test(source),
      preorder: /Pre-?order Bonus/i.test(source),
      autoshow: /\bAutoshow(?:\s+DLC)?\b/i.test(source)
    };
  });
}

async function loadStatsCollection() {
  const local = loadStatsLocalCollection();
  let device = local;
  if (!device) {
    const response = await fetch(`${STATS_COLLECTION_FILE}?v=${STATS_ASSET_VERSION}`, { cache: "force-cache" });
    device = response.ok ? normalizeStatsCollection(await response.json()) : emptyStatsCollection();
  }
  if (!window.fh6CollectionSync) return device;
  const remote = await window.fh6CollectionSync.loadRemote();
  return remote ? normalizeStatsCollection(window.fh6CollectionSync.mergeCollections(device, remote)) : device;
}

function loadStatsLocalCollection() {
  try {
    const value = window.localStorage.getItem(STATS_LOCAL_COLLECTION_KEY);
    return value ? normalizeStatsCollection(JSON.parse(value)) : null;
  } catch {
    return null;
  }
}

function saveStatsLocalCollection(collection) {
  try {
    window.localStorage.setItem(STATS_LOCAL_COLLECTION_KEY, `${JSON.stringify(collection, null, 2)}\n`);
  } catch {
    // Statistics remain usable when browser storage is unavailable.
  }
}

function renderStatistics(cars, collection) {
  const eligibleCars = getStatsEligibleCars(cars);
  const owned = eligibleCars.filter(car => collection.cars[car.id]?.owned === true);
  const valued = owned.filter(car => Number.isFinite(car.value));
  const garageValue = sumValues(valued);
  const completion = eligibleCars.length ? (owned.length / eligibleCars.length) * 100 : 0;

  animateRollingCredits(els.garageValue, garageValue);
  animateStatsNumber(els.ownedCars, owned.length, formatStatsNumber, 520);
  animateStatsNumber(els.completionRate, completion, value => `${value.toFixed(2)}%`, 520);

  els.garageValueSummary.textContent = `${owned.length} 辆已收藏车辆 · ${valued.length} 辆有价值数据`;
  renderTopCars(valued, collection);
  renderMakeValues(valued);
}

function getStatsEligibleCars(cars) {
  const settings = window.fh6InterfaceSettings || {};
  return cars.filter(car => {
    if (settings.showCollabCars === false && car.collaboration) return false;
    if (settings.showPreorderCars === false && car.preorder) return false;
    return true;
  });
}

function renderTopCars(cars, collection) {
  const ranked = [...cars].sort((left, right) => right.value - left.value).slice(0, 6);
  if (!ranked.length) {
    els.topCarsList.innerHTML = '<li class="statistics-empty">收藏车辆后，这里会显示价值排行。</li>';
    return;
  }
  els.topCarsList.innerHTML = ranked.map((car, index) => {
    const customName = String(collection.cars[car.id]?.customName || "").trim();
    return `
      <li>
        <span class="ranking-index">${index + 1}</span>
        <div><strong>${escapeStatsHtml(customName || car.name)}</strong><small>${escapeStatsHtml(formatStatsMake(car.make))}</small></div>
        <span class="ranking-value">${escapeStatsHtml(formatCredits(car.value))}</span>
      </li>
    `;
  }).join("");
}

function renderMakeValues(cars) {
  const makes = new Map();
  cars.forEach(car => {
    const current = makes.get(car.make) || { make: car.make, value: 0, count: 0 };
    current.value += car.value;
    current.count += 1;
    makes.set(car.make, current);
  });
  const ranked = [...makes.values()].sort((left, right) => right.value - left.value).slice(0, 10);
  const highest = ranked[0]?.value || 0;
  if (!ranked.length) {
    els.makeValueList.innerHTML = '<p class="statistics-empty">暂无已收藏车厂数据。</p>';
    return;
  }
  els.makeValueList.innerHTML = ranked.map(item => `
    <div class="make-value-row">
      <div class="make-value-heading">
        <strong>${escapeStatsHtml(formatStatsMake(item.make))}</strong>
        <span>${item.count} 辆 · ${escapeStatsHtml(formatCredits(item.value))}</span>
      </div>
      <div class="stats-bar" aria-hidden="true">
        <span class="stats-bar-fill" style="transform: scaleX(${highest ? item.value / highest : 0})"></span>
      </div>
    </div>
  `).join("");
}

function animateStatsNumber(element, target, formatter, duration) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || !Number.isFinite(target)) {
    element.textContent = formatter(target || 0);
    return;
  }
  const startedAt = performance.now();
  const update = now => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 4);
    element.textContent = formatter(target * eased);
    if (progress < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

const creditAnimationHandles = new WeakMap();

function animateRollingCredits(element, target, duration = 2200) {
  const value = Math.max(0, Math.round(Number(target) || 0));
  const formatted = formatStatsNumber(value);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const previousHandle = creditAnimationHandles.get(element);
  if (previousHandle) cancelAnimationFrame(previousHandle);
  element.setAttribute("aria-label", `${formatted} CR`);
  element.classList.add("rolling-number");
  if (reduceMotion) {
    creditAnimationHandles.delete(element);
    element.textContent = `${formatted} CR`;
    return;
  }

  const startedAt = performance.now();

  const update = now => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 4);
    element.textContent = `${formatStatsNumber(value * eased)} CR`;
    if (progress < 1) {
      creditAnimationHandles.set(element, requestAnimationFrame(update));
    } else {
      creditAnimationHandles.delete(element);
    }
  };

  creditAnimationHandles.set(element, requestAnimationFrame(update));
}

function sumValues(cars) {
  return cars.reduce((sum, car) => sum + car.value, 0);
}

function formatCredits(value) {
  return `${formatStatsNumber(Math.round(value || 0))} CR`;
}

function formatStatsNumber(value) {
  return new Intl.NumberFormat("en-US").format(Math.round(value || 0));
}

function formatStatsMake(make) {
  const english = String(make || "").trim() || "-";
  return typeof window.fh6FormatMakeName === "function"
    ? window.fh6FormatMakeName(english, window.fh6InterfaceSettings?.nameLanguage)
    : english;
}

function emptyStatsCollection() {
  return { version: 1, updatedAt: null, cars: {} };
}

function normalizeStatsCollection(value) {
  return {
    version: Number(value?.version) || 1,
    updatedAt: value?.updatedAt || null,
    cars: value?.cars && typeof value.cars === "object" ? value.cars : {}
  };
}

function setStatsStatus(message, tone) {
  els.statusText.textContent = message;
  els.statusStrip.classList.toggle("is-ok", tone === "ok");
  els.statusStrip.classList.toggle("is-error", tone === "error");
}

function escapeStatsHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

const CAR_DATABASE_FILE = "./data/cars.json";
const COLLECTION_FILE = "./collection.json";
const PLACEHOLDER_IMAGE = "./images/placeholder-car.svg";
const IMAGE_EXTENSIONS = ["jpg", "webp", "png"];
const LOCAL_COLLECTION_KEY = "fh6carlist.collection";
const ASSET_VERSION = "20261116-update";
const COLLECTION_SCHEMA_VERSION = 2;
const SORT_OPTIONS = [
  { value: "random", label: "随机排序" },
  { value: "vehicle-asc", label: "车名 A-Z" },
  { value: "vehicle-desc", label: "车名 Z-A" },
  { value: "year-desc", label: "年份新到旧" },
  { value: "year-asc", label: "年份旧到新" },
  { value: "price-desc", label: "价格高到低" },
  { value: "price-asc", label: "价格低到高" },
  { value: "pi-desc", label: "PI 高到低" },
  { value: "pi-asc", label: "PI 低到高" },
  { value: "owned-desc", label: "最近收藏" },
  { value: "owned-asc", label: "最早收藏" }
];
const MULTI_FILTER_KEYS = new Set(["owned", "rarity", "carType", "era", "group", "country", "source"]);
const OWNED_OPTIONS = [
  { value: "owned", label: "已收藏" },
  { value: "missing", label: "未收藏" },
  { value: "duplicate", label: "重复" }
];
const CAR_TYPE_TRANSLATIONS = {
  "Buggies": "越野沙滩车",
  "Classic Muscle": "经典肌肉车",
  "Classic Racers": "经典赛车",
  "Classic Rally": "经典拉力赛车",
  "Classic Sports Cars": "经典跑车",
  "Cult Cars": "狂热跑车",
  "Drift Cars": "漂移赛车",
  "Eclectic Domestics": "家庭多用车",
  "Extreme Track Toys": "极限赛道玩具",
  "GT Cars": "GT 赛车",
  "Hot Hatch": "高性能掀背车",
  "Hypercars": "顶级超跑",
  "Modern Muscle": "现代肌肉车",
  "Modern Rally": "现代拉力赛车",
  "Modern Sports Cars": "现代跑车",
  "Modern Super Saloons": "现代超级轿车",
  "Modern Supercars": "现代超级跑车",
  "Offroad": "越野车",
  "Pickups & 4x4's": "皮卡和四轮驱动车",
  "Rally Monsters": "拉力赛怪物",
  "Rare Classics": "稀有经典车",
  "Retro Hot Hatch": "复古高性能掀背车",
  "Retro Muscle": "复古肌肉车",
  "Retro Racers": "复古赛车",
  "Retro Rally": "复古拉力赛车",
  "Retro Sports Cars": "复古跑车",
  "Retro Super Saloons": "复古超级轿车",
  "Retro Supercars": "复古超级跑车",
  "Rods and Customs": "改装车和特制车",
  "Sports Utility Heroes": "运动型多功能英雄车",
  "Super GT": "超级豪华旅行车",
  "Super Hot Hatch": "超高性能掀背车",
  "Track Toys": "赛道玩具",
  "Unlimited Buggies": "无限制沙滩车",
  "Unlimited Offroad": "无限制越野车",
  "Utility Heroes": "多功能车",
  "UTV's": "全地形车"
};
const RARITY_TRANSLATIONS = {
  "COMMON": "普通",
  "RARE": "稀有",
  "EPIC": "史诗",
  "LEGENDARY": "传奇",
  "FORZA EDITION": "极限竞速特别版",
  "BARN FIND": "车房宝物",
  "TREASURE CAR": "宝藏车",
  "UNKNOWN": "未知"
};
const DRIVETRAIN_TRANSLATIONS = {
  FWD: "FWD",
  RWD: "RWD",
  AWD: "AWD"
};
const COUNTRY_TRANSLATIONS = {
  "Australia": "澳大利亚",
  "Austria": "奥地利",
  "Canada": "加拿大",
  "China": "中国",
  "Croatia": "克罗地亚",
  "Denmark": "丹麦",
  "France": "法国",
  "Germany": "德国",
  "Italy": "意大利",
  "Japan": "日本",
  "Korea": "韩国",
  "Sweden": "瑞典",
  "UK": "英国",
  "USA": "美国"
};
const MAKE_SEARCH_ALIASES = {
  mis: "Mitsubishi",
  mitsu: "Mitsubishi",
  lambo: "Lamborghini",
  merc: "Mercedes-Benz",
  chevy: "Chevrolet",
  vw: "Volkswagen",
  beemer: "BMW",
  bimmer: "BMW"
};

const state = {
  cars: [],
  collection: createEmptyCollection(),
  imageMap: new Map(),
  detailFrameReady: false,
  detailCarId: null,
  detailRequestId: 0,
  detailOpenTimer: null,
  photoObserver: null,
  justOwnedIds: new Set(),
  ownedAnimationTimers: new Map(),
  valueToastTimer: null,
  randomOrder: new Map(),
  cloudAvailable: false,
  hoverCard: null,
  hoverTimer: 0,
  hoverRaf: 0,
  hoverPointer: null,
  searchRenderRaf: 0,
  carRenderToken: 0,
  seasonalSourceTrigger: null,
  seasonalTooltipRaf: 0,
  filterDialogSnapshot: null,
  filterDialogSelection: null,
  filterDialogTouched: false,
  makeDialogSnapshot: null,
  makeDialogTouched: false,
  filters: {
    search: "",
    owned: [],
    make: "all",
    rarity: [],
    carType: [],
    era: [],
    group: [],
    drivetrain: "",
    country: [],
    source: [],
    singleSource: false,
    sort: "random"
  }
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  bindEvents();
  applyUrlFilters();
  warmUpSpeech();

  try {
    const [cars, collection, imageMap] = await Promise.all([
      loadCars(),
      loadCollection(),
      loadImageIndex()
    ]);
    state.cars = cars;
    state.collection = collection;
    state.imageMap = imageMap;
    prepareCarDetailFrame();
    refreshRandomOrder();
    populateFilters();
    render();
    setStatus(`已加载 ${state.cars.length} 辆车。`, "ok");
    window.dispatchEvent(new CustomEvent("fh6:page-ready"));
  } catch (error) {
    console.error(error);
    setStatus(error.message || "加载失败。", "error");
    els.vehicleGrid.innerHTML = `<p class="empty-state">加载失败，请检查数据文件。</p>`;
  }
}

function warmUpSpeech() {
  if (!window.fh6Speech) return;
  window.fh6Speech.loadAudioManifest?.().catch(error => {
    console.warn("audio manifest not loaded:", error);
  });
  if (!window.fh6Speech.isSupported()) return;
  window.fh6Speech.loadVoices().catch(error => {
    console.warn("speech voices not loaded:", error);
  });
}

function cacheElements() {
  els.statusStrip = document.querySelector(".status-strip");
  els.statusText = document.getElementById("statusText");
  els.searchInput = document.getElementById("searchInput");
  els.singleSourceInput = document.getElementById("singleSourceInput");
  els.filterButtons = [...document.querySelectorAll("[data-filter-picker]")];
  els.filterDialog = document.getElementById("filterDialog");
  els.filterDialogTitle = document.getElementById("filterDialogTitle");
  els.filterDialogHint = document.getElementById("filterDialogHint");
  els.filterList = document.getElementById("filterList");
  els.makeFilterBtn = document.getElementById("makeFilterBtn");
  els.makeFilterText = document.getElementById("makeFilterText");
  els.makeFilterMeta = document.getElementById("makeFilterMeta");
  els.makeDialog = document.getElementById("makeDialog");
  els.makeList = document.getElementById("makeList");
  els.progressSummary = document.getElementById("progressSummary");
  els.progressFill = document.getElementById("progressFill");
  els.garageValueToast = document.getElementById("garageValueToast");
  els.garageValueToastAmount = document.getElementById("garageValueToastAmount");
  els.visibleCount = document.getElementById("visibleCount");
  els.vehicleGrid = document.getElementById("vehicleGrid");
  els.carDetailDialog = document.getElementById("carDetailDialog");
  els.carDetailFrame = document.getElementById("carDetailFrame");
  els.carDetailCloseBtn = document.getElementById("carDetailCloseBtn");
  els.performanceTooltip = document.createElement("div");
  els.performanceTooltip.className = "performance-hover-tooltip";
  els.performanceTooltip.hidden = true;
  els.performanceTooltip.setAttribute("role", "tooltip");
  els.performanceTooltip.setAttribute("aria-hidden", "true");
  document.body.append(els.performanceTooltip);
  els.seasonalSourceTooltip = document.createElement("div");
  els.seasonalSourceTooltip.id = "seasonalSourceTooltip";
  els.seasonalSourceTooltip.className = "seasonal-source-tooltip";
  els.seasonalSourceTooltip.hidden = true;
  els.seasonalSourceTooltip.setAttribute("role", "tooltip");
  els.seasonalSourceTooltip.setAttribute("aria-hidden", "true");
  document.body.append(els.seasonalSourceTooltip);
}

function bindEvents() {

  els.searchInput.addEventListener("input", () => {
    state.filters.search = normalizeSearch(els.searchInput.value);
    scheduleSearchRender();
  });
  els.singleSourceInput.addEventListener("change", () => {
    state.filters.singleSource = els.singleSourceInput.checked;
    render();
  });

  els.makeFilterBtn.addEventListener("click", openMakeDialog);
  els.makeList.addEventListener("click", event => {
    const button = event.target.closest("[data-make-value]");
    if (!button) return;
    setMakeFilter(button.dataset.makeValue);
  });
  els.makeDialog.addEventListener("click", event => {
    if (event.target === els.makeDialog) closeMakeDialog();
  });
  els.filterButtons.forEach(button => {
    button.addEventListener("click", () => openFilterDialog(button.dataset.filterPicker));
  });
  setupNativePickers();
  els.filterList.addEventListener("click", event => {
    const button = event.target.closest("[data-filter-value]");
    if (!button) return;
    setFilterValue(els.filterDialog.dataset.filterKey, button.dataset.filterValue);
  });
  els.filterDialog.addEventListener("click", event => {
    if (event.target === els.filterDialog) closeFilterDialog();
  });
  els.filterDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeFilterDialog();
  });
  els.makeDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeMakeDialog();
  });
  bindOptionRail(els.makeList);
  els.carDetailCloseBtn.addEventListener("click", closeCarDetail);
  els.carDetailDialog.addEventListener("click", event => {
    if (event.target === els.carDetailDialog) closeCarDetail();
  });
  els.carDetailDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeCarDetail();
  });
  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || event.source !== els.carDetailFrame.contentWindow) return;
    if (event.data?.type === "fh6:detail-shell-ready") {
      state.detailFrameReady = true;
      if (state.detailCarId) sendCarDetail();
    }
    if (event.data?.type === "fh6:detail-ready" && state.detailCarId && event.data.requestId === state.detailRequestId) {
      clearTimeout(state.detailOpenTimer);
      if (!els.carDetailDialog.open) {
        if (typeof els.carDetailDialog.showModal === "function") els.carDetailDialog.showModal();
        else els.carDetailDialog.setAttribute("open", "");
      }
    }
    if (event.data?.type === "fh6:close-detail") closeCarDetail();
    if (event.data?.type === "fh6:collection-saved") {
      state.collection = normalizeCollection(event.data.collection);
      saveCollectionToLocalStorage({ sync: false });
      render();
    }
  });
  window.addEventListener("fh6:collection-sync", event => {
    if (event.detail?.status === "available") state.cloudAvailable = true;
    if (["synced", "error"].includes(event.detail?.status)) {
      setStatus(event.detail.message, event.detail.status === "error" ? "warn" : "ok");
    }
  });
  window.addEventListener("fh6:collection-remote", event => {
    applyRemoteCollection(event.detail?.collection);
  });
  window.addEventListener("fh6:settings-change", () => {
    if (state.cars.length) render();
  });

  els.vehicleGrid.addEventListener("change", event => {
    const input = event.target.closest("[data-owned-toggle]");
    if (!input) return;
    toggleOwned(input.dataset.carId, input.checked);
  });

  els.vehicleGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-speak-text]");
    if (!button) return;
    event.stopPropagation();
    speakText(button.dataset.speakText, button, button.dataset.audioId);
  });

  els.vehicleGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-copy-car-name]");
    if (!button) return;
    event.stopPropagation();
    copyCarName(button.dataset.copyCarName, button);
  });

  els.vehicleGrid.addEventListener("click", event => {
    if (event.target.closest("button, input, label, a, [data-seasonal-source]")) return;
    const card = event.target.closest("[data-car-id]");
    if (!card) return;
    openCarDetail(card.dataset.carId);
  });

  els.vehicleGrid.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    const card = event.target.closest("[data-car-id]");
    if (!card) return;
    openCarDetail(card.dataset.carId);
  });

  els.vehicleGrid.addEventListener("error", event => {
    if (event.target instanceof HTMLImageElement) {
      showPlaceholderImage(event.target);
    }
  }, true);
  els.vehicleGrid.addEventListener("pointerover", handleCardPointerOver);
  els.vehicleGrid.addEventListener("pointermove", handleCardPointerMove);
  els.vehicleGrid.addEventListener("pointerout", handleCardPointerOut);
  els.vehicleGrid.addEventListener("pointerover", handleSeasonalSourcePointerOver);
  els.vehicleGrid.addEventListener("pointerout", handleSeasonalSourcePointerOut);
  els.vehicleGrid.addEventListener("focusin", handleSeasonalSourceFocusIn);
  els.vehicleGrid.addEventListener("focusout", handleSeasonalSourceFocusOut);
  window.addEventListener("scroll", () => {
    clearPerformanceHover();
    hideSeasonalSourceTooltip();
  }, { passive: true });
}

function applyUrlFilters() {
  const params = new URLSearchParams(window.location.search);
  const owned = params.get("owned") || params.get("filter");
  if (owned === "owned") state.filters.owned = ["owned"];
  if (els.searchInput && params.has("search")) {
    const search = params.get("search") || "";
    els.searchInput.value = search;
    state.filters.search = normalizeSearch(search);
  }
}

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[-‐‑‒–—_/'’+.]+/gu, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function scheduleSearchRender() {
  window.cancelAnimationFrame(state.searchRenderRaf);
  state.searchRenderRaf = window.requestAnimationFrame(() => {
    state.searchRenderRaf = 0;
    renderSearchResults();
  });
}

function matchesSearchValue(value, search) {
  const text = normalizeSearch(value);
  if (!text || !search) return false;
  const compactQuery = search.replace(/\s+/gu, "");
  const tokens = text.split(" ").filter(Boolean);
  const shortAscii = /^[a-z0-9]{1,2}$/i.test(compactQuery);

  if (shortAscii) {
    if (compactQuery.length === 1) return tokens.some(token => token === compactQuery);
    const joinedBoundary = tokens.some((token, index) => {
      const nextToken = tokens[index + 1];
      if (!nextToken || !(/[0-9]/.test(token) || token.length === 1 || nextToken.length === 1)) return false;
      return `${token.slice(-1)}${nextToken.slice(0, 1)}` === compactQuery;
    });
    if (joinedBoundary) return true;
    return tokens.some(token => (
      token === compactQuery
      || token.startsWith(compactQuery) && /^\d/.test(token.slice(compactQuery.length))
    ));
  }
  if (text.includes(search)) return true;
  if (tokens.some(token => token.includes(compactQuery))) return true;
  if (search.includes(" ")) return text.replace(/\s+/gu, "").includes(compactQuery);
  return compactQuery.length >= 4 && text.replace(/\s+/gu, "").includes(compactQuery);
}

function getHoverCard(event) {
  if (event.pointerType && event.pointerType !== "mouse") return null;
  const card = event.target.closest?.(".vehicle-card");
  return card && els.vehicleGrid.contains(card) ? card : null;
}

function handleCardPointerOver(event) {
  if (event.target.closest?.("[data-seasonal-source]")) return;
  const card = getHoverCard(event);
  if (!card || (event.relatedTarget && card.contains(event.relatedTarget))) return;
  clearPerformanceHover();
  state.hoverCard = card;
  state.hoverPointer = { x: event.clientX, y: event.clientY };
  state.hoverTimer = window.setTimeout(() => {
    const car = state.cars.find(item => item.id === card.dataset.carId);
    if (!car || state.hoverCard !== card) return;
    const point = state.hoverPointer || { x: event.clientX, y: event.clientY };
    showPerformanceTooltip(car, point.x, point.y);
  }, 1500);
}

function handleCardPointerMove(event) {
  if (!state.hoverCard || event.pointerType && event.pointerType !== "mouse") return;
  if (event.target.closest?.(".vehicle-card") !== state.hoverCard) return;
  state.hoverPointer = { x: event.clientX, y: event.clientY };
  if (els.performanceTooltip.hidden) return;
  if (state.hoverRaf) return;
  state.hoverRaf = window.requestAnimationFrame(() => {
    state.hoverRaf = 0;
    const point = state.hoverPointer;
    if (point) positionPerformanceTooltip(point.x, point.y);
  });
}

function handleCardPointerOut(event) {
  const card = getHoverCard(event);
  if (!card || (event.relatedTarget && card.contains(event.relatedTarget))) return;
  clearPerformanceHover();
}

function clearPerformanceHover() {
  window.clearTimeout(state.hoverTimer);
  state.hoverTimer = 0;
  state.hoverCard = null;
  state.hoverPointer = null;
  if (state.hoverRaf) {
    window.cancelAnimationFrame(state.hoverRaf);
    state.hoverRaf = 0;
  }
  hidePerformanceTooltip();
}

function showPerformanceTooltip(car, clientX, clientY) {
  const metrics = [
    ["速度", car.speed],
    ["操控", car.handling],
    ["加速", car.acceleration],
    ["起步", car.launch],
    ["刹车", car.braking],
    ["越野", car.offroad]
  ];
  els.performanceTooltip.innerHTML = `
    <strong>六维数据</strong>
    <dl>${metrics.map(([label, value]) => `
      <div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(formatPerformanceValue(value))}</dd></div>
    `).join("")}</dl>
  `;
  els.performanceTooltip.hidden = false;
  els.performanceTooltip.setAttribute("aria-hidden", "false");
  els.performanceTooltip.classList.add("is-visible");
  positionPerformanceTooltip(clientX, clientY);
}

function hidePerformanceTooltip() {
  if (!els.performanceTooltip) return;
  els.performanceTooltip.classList.remove("is-visible");
  els.performanceTooltip.hidden = true;
  els.performanceTooltip.setAttribute("aria-hidden", "true");
}

function positionPerformanceTooltip(clientX, clientY) {
  if (!els.performanceTooltip || els.performanceTooltip.hidden) return;
  const margin = 10;
  const gap = 14;
  const rect = els.performanceTooltip.getBoundingClientRect();
  let left = clientX + gap;
  let top = clientY + gap;
  if (left + rect.width > window.innerWidth - margin) left = clientX - rect.width - gap;
  if (top + rect.height > window.innerHeight - margin) top = clientY - rect.height - gap;
  left = Math.max(margin, Math.min(left, window.innerWidth - rect.width - margin));
  top = Math.max(margin, Math.min(top, window.innerHeight - rect.height - margin));
  els.performanceTooltip.style.left = `${Math.round(left)}px`;
  els.performanceTooltip.style.top = `${Math.round(top)}px`;
}

function formatPerformanceValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : "—";
}

function applyRemoteCollection(remoteCollection) {
  if (!remoteCollection || !window.fh6CollectionSync) return;
  const previous = state.collection;
  const merged = normalizeCollection(window.fh6CollectionSync.mergeCollections(previous, normalizeCollection(remoteCollection)));
  if (JSON.stringify(merged) === JSON.stringify(previous)) return;

  const changedIds = new Set([...Object.keys(previous.cars), ...Object.keys(merged.cars)].filter(id => (
    JSON.stringify(previous.cars[id] || null) !== JSON.stringify(merged.cars[id] || null)
  )));
  state.collection = merged;
  saveCollectionToLocalStorage({ sync: false });
  if (!state.cars.length) return;

  const needsFullRender = state.filters.search || state.filters.owned.length || state.filters.sort.startsWith("owned-");
  if (needsFullRender) {
    render();
  } else {
    renderStats();
    changedIds.forEach(id => {
      updateOwnedCard(id, isOwned(id));
    });
  }
  setStatus("已同步其他设备的收藏。", "ok");
}

function prepareCarDetailFrame() {
  if (els.carDetailFrame.hasAttribute("src")) return;
  els.carDetailFrame.src = "car-detail.html?embedded=1&shell=1&v=20261116-instant";
}

function sendCarDetail() {
  const car = state.cars.find(item => item.id === state.detailCarId);
  if (!car) return;
  els.carDetailFrame.contentWindow.postMessage({
    type: "fh6:show-detail",
    requestId: state.detailRequestId,
    car,
    collection: state.collection,
    imageUrl: getCarImageUrl(car) || PLACEHOLDER_IMAGE
  }, window.location.origin);
}

function openCarDetail(carId) {
  const car = state.cars.find(item => item.id === carId);
  if (!car) return;
  state.detailCarId = carId;
  state.detailRequestId += 1;
  document.getElementById("carDetailDialogTitle").textContent = car.fullName;
  clearTimeout(state.detailOpenTimer);
  state.detailOpenTimer = setTimeout(() => {
    state.detailCarId = null;
    state.detailRequestId += 1;
    setStatus("车辆详情暂时无法打开，请重试。", "error");
  }, 15000);
  prepareCarDetailFrame();
  if (state.detailFrameReady) sendCarDetail();
}

function closeCarDetail() {
  state.detailCarId = null;
  state.detailRequestId += 1;
  clearTimeout(state.detailOpenTimer);
  if (typeof els.carDetailDialog.close === "function" && els.carDetailDialog.open) {
    els.carDetailDialog.close();
  } else {
    els.carDetailDialog.removeAttribute("open");
  }
}

async function loadCars() {
  const response = await fetch(`${CAR_DATABASE_FILE}?v=${ASSET_VERSION}`, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`无法读取车辆数据库：${CAR_DATABASE_FILE}`);
  }
  const database = await response.json();
  if (!Array.isArray(database?.cars) || !database.cars.length) {
    throw new Error("车辆数据库为空。");
  }

  return database.cars.map((car, index) => {
    const referenceSource = [car.collection, car.addOns].filter(Boolean).join(", ");
    const seasonalEvents = Array.isArray(car.seasonalEvents) ? car.seasonalEvents : [];
    const sourceItems = getSourceItems(referenceSource || car.origin);
    applySeasonalSourceDetails(sourceItems, seasonalEvents);
    return {
      ...car,
      referenceId: car.catalogId || car.id,
      price: Number.isFinite(car.value) ? car.value : car.basePrice,
      seasonalEvents,
      era: getCarEra(car.year),
      sourceItems,
      sourceText: sourceItems.length
        ? sourceItems.map(item => item.label).join("、")
        : translateSource(referenceSource || car.origin),
      sourceSearchText: getSourceSearchText(sourceItems, seasonalEvents),
      index
    };
  });
}

function getCarEra(year) {
  if (!Number.isFinite(year)) return "未知年代";
  if (year >= 2100) return "未来车型";
  return `${Math.floor(year / 10) * 10}s`;
}

function translateCountry(country) {
  return COUNTRY_TRANSLATIONS[country] || country || "-";
}

function formatCountry(country) {
  return translateCountry(country);
}

function translateSource(source) {
  const text = cleanCsvText(source)
    .replace(/^"+|"+$/g, "")
    .replace(/\\"/g, "\"");
  if (!text) return "-";

  const replacements = [
    [/Festival Playlist History Reward\s*\(([\d,]+)\s*lifetime points?\)/gi, (_, points) => `季节赛历史奖励（累计 ${points} 分）`],
    [/Collection Journal\s*\(([^:()]+):\s*([\d,?]+)\s*points?\)/gi, (_, category, points) => `收藏簿（${translateJournalCategory(category)}：${points} 点）`],
    [/Car Mastery:\s*([^,;]+)/gi, (_, vehicle) => `车辆熟练度（来自 ${vehicle.trim()} 的技能树）`],
    [/Loyalty Reward:\s*([^,;]+)/gi, (_, game) => `忠诚奖励（玩过${translateRewardGame(game)}）`],
    [/Seasonal:\s*([^,;]+)/gi, (_, detail) => translateSeasonalDetail(detail)],
    [/Treasure Car:\s*([^,;]+)/gi, (_, location) => `宝藏车：${translateMapLocation(location)}`],
    [/Barn Find:\s*([^,;]+)/gi, (_, location) => `车房宝物：${translateMapLocation(location)}`],
    [/Earn the\s+(Blue|Yellow|Pink|Orange|Green|Purple|Gold)\s+wristband/gi, (_, color) => `获得${translateWristbandColor(color)}腕带`],
    [/Autoshow DLC(?::\s*[^,;]+)?/gi, "车展（需购买对应 DLC）"],
    [/Autoshow/gi, "车展"],
    [/Wheelspin/gi, "抽奖"],
    [/Collection Journal/gi, "收藏簿"],
    [/Loyalty Reward/gi, "忠诚奖励"],
    [/Preorder Bonus/gi, "预购奖励"],
    [/Seasonal/gi, "季节赛"],
    [/Partnership DLC/gi, "联动 DLC"],
    [/Car Pass/gi, "车辆通行证"],
    [/Welcome Pack/gi, "欢迎包"],
    [/VIP/gi, "VIP"],
    [/Time Attack Car Pack/gi, "计时挑战车辆包"],
    [/Italian Passion Car Pack/gi, "意式激情车辆包"],
    [/Hard to Find/gi, "季节赛"],
    [/Barn Find/gi, "车房宝物"],
    [/Treasure Car/gi, "宝藏车"],
    [/Car Mastery/gi, "车辆熟练度"],
    [/Aftermarket Car/gi, "路边改装车"],
    [/Unobtainable/gi, "暂时无法获得"],
    [/wristband/gi, "腕带"],
    [/Gifted(?: DLC)?:?/gi, ""],
    [/Complete the Prologue/gi, "完成序章"],
    [/Earn/gi, "获得"],
    [/points in the/gi, "点数于"],
    [/category in the/gi, "分类"],
    [/Promotional/gi, "联动"],
    [/DLC/gi, "DLC"]
  ];

  return replacements
    .reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text)
    .replace(/\s*[,;]\s*/g, "、")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function getSourceItems(source) {
  const text = cleanCsvText(source)
    .replace(/^"+|"+$/g, "")
    .replace(/\\"/g, "\"")
    .replace(/\(DLC:\s*([^)]+)\)/gi, "; $1");
  if (!text) return [];

  const knownItems = [];
  const add = (value, label) => knownItems.push({ value, label });

  if (/Autoshow DLC/i.test(text)) add("Autoshow DLC", "车展（需购买对应 DLC）");
  if (/Autoshow(?! DLC)/i.test(text)) add("Autoshow", "车展");
  if (/Wheelspin/i.test(text)) add("Wheelspin", "抽奖");

  const journal = text.match(/Collection Journal\s*\(([^:()]+):\s*([\d,?]+)\s*points?\)/i);
  if (journal) add("Collection Journal", `收藏簿（${translateJournalCategory(journal[1])}：${journal[2]} 点）`);
  else if (/Collection Journal/i.test(text)) add("Collection Journal", "收藏簿");

  const mastery = text.match(/Car Mastery:\s*([^,;]+)/i);
  if (mastery) add("Car Mastery", `车辆熟练度（来自 ${mastery[1].trim()} 的技能树）`);
  else if (/Car Mastery/i.test(text)) add("Car Mastery", "车辆熟练度");

  const seasonal = text.match(/Seasonal:\s*([^,;]+)/i);
  if (seasonal) add("Seasonal", translateSeasonalDetail(seasonal[1]));
  else if (/Seasonal|Hard to Find/i.test(text)) add("Seasonal", "季节赛");

  const historyReward = text.match(/Festival Playlist History Reward\s*\(([\d,]+)\s*lifetime points?\)/i);
  if (historyReward) add("Seasonal", `季节赛历史奖励（累计 ${historyReward[1]} 分）`);

  const loyalty = text.match(/Loyalty Reward:\s*([^,;]+)/i);
  if (loyalty) add("Loyalty", `忠诚奖励（玩过${translateRewardGame(loyalty[1])}）`);
  else if (/Loyalty/i.test(text)) add("Loyalty", "忠诚奖励");

  const aftermarket = text.match(/Aftermarket Car(?:\s*\(([^)]+)\))?/i);
  if (aftermarket) add("Aftermarket Car", aftermarket[1] ? `路边改装车（${translateMapLocation(aftermarket[1])}）` : "路边改装车");

  const fixedItems = [
    ["Car Pass", "车辆通行证", /Car Pass/i],
    ["Welcome Pack", "欢迎包", /Welcome Pack/i],
    ["VIP", "VIP", /\bVIP\b/i],
    ["Preorder Bonus", "预购奖励", /Pre-?order Bonus/i],
    ["Partnership DLC", "联动 DLC", /Partnership DLC/i],
    ["Time Attack Car Pack", "计时挑战车辆包", /Time Attack Car Pack/i],
    ["Italian Passion Car Pack", "意式激情车辆包", /Italian Passion Car Pack/i],
    ["Promotional", "联动活动", /Promotional/i],
    ["Unobtainable", "暂时无法获得", /Unobtainable/i],
    ["Complete the Prologue", "完成序章", /Complete the Prologue/i]
  ];
  fixedItems.forEach(([value, label, pattern]) => {
    if (pattern.test(text)) add(value, label);
  });

  const barnFind = text.match(/Barn Find:\s*([^,;]+)/i);
  const treasureCar = text.match(/Treasure Car:\s*([^,;]+)/i);
  const wristband = text.match(/Earn the\s+(Blue|Yellow|Pink|Orange|Green|Purple|Gold)\s+wristband/i);
  if (barnFind) knownItems.push({ value: "Barn Find", label: `车房宝物：${translateMapLocation(barnFind[1])}` });
  if (treasureCar) knownItems.push({ value: "Treasure Car", label: `宝藏车：${translateMapLocation(treasureCar[1])}` });
  if (wristband) knownItems.push({ value: "Wristband", label: `获得${translateWristbandColor(wristband[1])}腕带` });
  else if (/wristband/i.test(text)) knownItems.push({ value: "Wristband", label: "腕带奖励" });

  if (knownItems.length) return dedupeSourceItems(knownItems);

  return dedupeSourceItems(text
    .split(/\s*[,;]\s*/g)
    .map(value => value.trim())
    .filter(Boolean)
    .map(value => ({
      value,
      label: translateSourceItem(value)
    })));
}

function translateWristbandColor(color) {
  const colors = {
    Blue: "蓝色",
    Yellow: "黄色",
    Pink: "粉色",
    Orange: "橙色",
    Green: "绿色",
    Purple: "紫色",
    Gold: "金色"
  };
  const key = String(color || "").trim();
  return colors[key.charAt(0).toUpperCase() + key.slice(1).toLowerCase()] || key;
}

function translateJournalCategory(category) {
  const categories = {
    "Tokyo City Food Delivery": "东京城市美食配送",
    "Houses": "房屋",
    "Regional Mascots": "地区吉祥物",
    "Yuji's Auto": "裕司汽车",
    "Moto Auto Zine": "汽车杂志",
    "Photography": "摄影",
    "Horizon Promo": "地平线宣传",
    "Car Collection": "车辆收藏",
    "Garages": "车库",
    "Cross Country Racing": "越野赛",
    "Touge & Street Racing": "山道与街头赛",
    "Trailblazers": "拓荒者",
    "Dirt Rivals": "泥地劲敌",
    "Horizon Play": "地平线游乐场",
    "Master Explorer": "探索大师",
    "Bonus Boards": "奖励广告牌",
    "Danger Signs": "危险标志",
    "Discovery": "探索发现",
    "Car Upgrades": "车辆升级",
    "Dirt Racing": "泥地赛",
    "Day Trips": "一日游",
    "Speed Zones": "测速区间",
    "Cross Country Rivals": "越野劲敌",
    "Speed Traps": "测速照相",
    "Drift Zones": "漂移区域",
    "Road Rivals": "公路劲敌",
    "Touge & Street Rivals": "山道与街头劲敌",
    "Drift Club Japan": "日本漂移俱乐部",
    "Skills": "技术分数",
    "Horizon Legend": "地平线传奇",
    "Horizon Life Events": "地平线生活赛事",
    "Road Racing": "公路赛"
  };
  const text = cleanCsvText(category);
  return categories[text] || text;
}

function translateSeasonalDetail(detail) {
  const text = cleanCsvText(detail);
  if (/Specific series not announced/i.test(text)) return "季节赛";
  return `季节赛（${text
    .replace(/Series 1 Welcome to Japan/gi, "第 1 系列“欢迎来到日本”")
    .replace(/Series 2 Horizon Decades/gi, "第 2 系列“地平线年代”")
    .replace(/Series 3 Italian Exotics/gi, "第 3 系列“意式激情”")
    .replace(/Series reward/gi, "系列奖励")
    .replace(/Summer/gi, "夏季")
    .replace(/Autumn/gi, "秋季")
    .replace(/Winter/gi, "冬季")
    .replace(/Spring/gi, "春季")
    .replace(/([\d,]+)\s*points?/gi, "$1 分")
    .replace(/\(([\d,]+) 分\)/g, "$1 分")
    .replace(/\s*-\s*/g, " · ")}）`;
}

function applySeasonalSourceDetails(sourceItems, events) {
  if (!events.length) return;
  const item = sourceItems.find(source => source.value === "Seasonal");
  if (item) item.label = "季节赛";
  else sourceItems.push({ value: "Seasonal", label: "季节赛" });
}

function getSourceSearchText(sourceItems, events) {
  const values = sourceItems
    .filter(item => item.value !== "Seasonal")
    .flatMap(item => [item.value, item.label]);
  if (events.length) values.push("季节赛", "Seasonal");
  events.forEach(event => {
    const match = cleanCsvText(event?.series).match(/^Series\s+(\d+)$/i);
    if (match) values.push(`Series ${match[1]}`, `第 ${match[1]} 系列`, `第${match[1]}系列`);
  });
  return values.map(stripSourceSearchMetrics).filter(Boolean).join(" ");
}

function stripSourceSearchMetrics(value) {
  return cleanCsvText(value)
    .replace(/\b\d[\d,.]*\s*(?:points?|pts?|cr)\b/gi, " ")
    .replace(/\d[\d,.]*\s*(?:点|分)(?=[）)\s]|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatSeasonalEventCompact(event) {
  const seriesMatch = cleanCsvText(event?.series).match(/^Series\s+(\d+)$/i);
  const series = seriesMatch ? `第 ${seriesMatch[1]} 系列赛` : "季节赛历史";
  const seasonNames = { Summer: "夏季", Autumn: "秋季", Winter: "冬季", Spring: "春季", "—": "" };
  const rawSeason = cleanCsvText(event?.season);
  const season = seasonNames[rawSeason] ?? rawSeason;
  const points = Number(event?.points);
  return [
    series,
    season,
    Number.isFinite(points) && points > 0 ? `${points} 分奖励` : ""
  ].filter(Boolean).join(" · ");
}

function renderCardSource(car) {
  const standardSources = (car.sourceItems || [])
    .filter(item => item.value !== "Seasonal")
    .map(item => item.label)
    .filter(Boolean);
  const text = standardSources.length ? standardSources.map(escapeHtml).join("、") : "";
  const seasonalSource = car.seasonalEvents?.length
    ? `<span class="seasonal-source-inline">季节赛<span class="seasonal-source-info" tabindex="0" data-seasonal-source="${escapeHtml(car.id)}" aria-label="查看季节赛详情" aria-describedby="seasonalSourceTooltip">!</span></span>`
    : "";
  return [text, seasonalSource].filter(Boolean).join(text && seasonalSource ? "、" : "") || "-";
}

function getSeasonalSourceTrigger(event) {
  const trigger = event.target.closest?.("[data-seasonal-source]");
  return trigger && els.vehicleGrid.contains(trigger) ? trigger : null;
}

function handleSeasonalSourcePointerOver(event) {
  if (event.pointerType && event.pointerType !== "mouse") return;
  const trigger = getSeasonalSourceTrigger(event);
  if (!trigger || event.relatedTarget && trigger.contains(event.relatedTarget)) return;
  const car = state.cars.find(item => item.id === trigger.dataset.seasonalSource);
  if (car) showSeasonalSourceTooltip(car, trigger);
}

function handleSeasonalSourcePointerOut(event) {
  if (event.pointerType && event.pointerType !== "mouse") return;
  const trigger = getSeasonalSourceTrigger(event);
  if (!trigger || event.relatedTarget && trigger.contains(event.relatedTarget)) return;
  hideSeasonalSourceTooltip(trigger);
}

function handleSeasonalSourceFocusIn(event) {
  const trigger = getSeasonalSourceTrigger(event);
  if (!trigger) return;
  const car = state.cars.find(item => item.id === trigger.dataset.seasonalSource);
  if (car) showSeasonalSourceTooltip(car, trigger, true);
}

function handleSeasonalSourceFocusOut(event) {
  const trigger = getSeasonalSourceTrigger(event);
  if (trigger) hideSeasonalSourceTooltip(trigger);
}

function showSeasonalSourceTooltip(car, trigger, keyboard = false) {
  clearPerformanceHover();
  els.seasonalSourceTooltip.innerHTML = `
    <strong>${escapeHtml(`${displayYear(car.year)} ${getDisplayCarName(car)}`)}</strong>
    <ul>${car.seasonalEvents.map(event => `<li>${escapeHtml(formatSeasonalEventCompact(event))}</li>`).join("")}</ul>
  `;
  state.seasonalSourceTrigger = trigger;
  els.seasonalSourceTooltip.hidden = false;
  els.seasonalSourceTooltip.setAttribute("aria-hidden", "false");
  els.seasonalSourceTooltip.classList.toggle("is-keyboard", keyboard);
  positionSeasonalSourceTooltip(trigger);
  window.cancelAnimationFrame(state.seasonalTooltipRaf);
  state.seasonalTooltipRaf = window.requestAnimationFrame(() => {
    state.seasonalTooltipRaf = 0;
    els.seasonalSourceTooltip.classList.add("is-visible");
  });
}

function positionSeasonalSourceTooltip(trigger) {
  const gap = 8;
  const viewportPadding = 10;
  const triggerRect = trigger.getBoundingClientRect();
  const tooltipRect = els.seasonalSourceTooltip.getBoundingClientRect();
  let side = "right";
  let left = triggerRect.right + gap;
  if (left + tooltipRect.width > window.innerWidth - viewportPadding) {
    side = "left";
    left = triggerRect.left - tooltipRect.width - gap;
  }
  left = Math.max(viewportPadding, Math.min(left, window.innerWidth - tooltipRect.width - viewportPadding));
  const top = Math.max(
    viewportPadding,
    Math.min(triggerRect.top - 4, window.innerHeight - tooltipRect.height - viewportPadding)
  );
  els.seasonalSourceTooltip.dataset.side = side;
  els.seasonalSourceTooltip.style.left = `${Math.round(left)}px`;
  els.seasonalSourceTooltip.style.top = `${Math.round(top)}px`;
}

function hideSeasonalSourceTooltip(trigger = null) {
  if (trigger && state.seasonalSourceTrigger !== trigger) return;
  window.cancelAnimationFrame(state.seasonalTooltipRaf);
  state.seasonalTooltipRaf = 0;
  els.seasonalSourceTooltip?.classList.remove("is-visible", "is-keyboard");
  els.seasonalSourceTooltip?.setAttribute("aria-hidden", "true");
  if (els.seasonalSourceTooltip) els.seasonalSourceTooltip.hidden = true;
  els.seasonalSourceTrigger = null;
}

function translateRewardGame(game) {
  const games = {
    "Forza Motorsport (2023)": "《极限竞速》（2023）",
    "Forza Horizon 5": "《极限竞速：地平线 5》",
    "Forza Horizon 4": "《极限竞速：地平线 4》",
    "Forza Horizon 3": "《极限竞速：地平线 3》",
    "Forza Horizon 2": "《极限竞速：地平线 2》",
    "Forza Horizon": "《极限竞速：地平线》"
  };
  const text = cleanCsvText(game);
  return games[text] || `《${text}》`;
}

function translateMapLocation(location) {
  const text = cleanCsvText(location);
  const locations = {
    "North Ito": "伊东北部",
    "Southwest Tokyo": "东京西南部",
    "Northwest Ohtani": "大谷西北部",
    "Central Minamino": "南野中部",
    "Central Sotoyama": "外山中部",
    "North Hokubu": "北部地区北侧",
    "West Takashiro": "高城西部",
    "North Shimanoyama": "岛山北部",
    "Southeast Nangan": "南岸东南部",
    "West Minamino": "南野西部",
    "West of The Estate": "庄园西侧",
    "East Shimanoyama": "岛山东部",
    "Southwest Nangan": "南岸西南部",
    "Southwest Ito": "伊东西南部",
    "Northwest Shimanoyama": "岛山西北部",
    "South Ohtani": "大谷南部",
    "South of the Horizon Festival": "地平线嘉年华南侧",
    "East Ito": "伊东东部",
    "Southwest Ohtani": "大谷西南部",
    "Central Ito": "伊东中部",
    "Central Takashiro": "高城中部",
    "Daikoku Parking Area": "大黑停车区",
    "Horizon Festival Drag Strip": "地平线嘉年华直线加速赛道",
    "Sotoyama Ski Resort": "外山滑雪场"
  };
  const translated = locations[text];
  return translated ? `${translated}（${text}）` : text;
}

function dedupeSourceItems(items) {
  const map = new Map();
  items.forEach(item => {
    if (!map.has(item.value)) map.set(item.value, item);
  });
  return [...map.values()];
}

function getSourceMethodCount(items) {
  const requirements = new Set([
    "Car Pass",
    "Welcome Pack",
    "Time Attack Car Pack",
    "Italian Passion Car Pack",
    "Partnership DLC"
  ]);
  const values = new Set((items || [])
    .filter(item => !requirements.has(item.value))
    .map(item => item.value));
  return values.size;
}

function translateSourceItem(value) {
  const text = cleanCsvText(value);
  const exact = {
    "Aftermarket": "路边改装车",
    "Aftermarket Car": "路边改装车",
    "Autoshow": "车展",
    "Autoshow DLC": "车展（需购买对应 DLC）",
    "Car Pass": "车辆通行证",
    "Collection Journal": "收藏簿",
    "Car Mastery": "车辆熟练度",
    "Italian Passion Car Pack": "意式激情车辆包",
    "Loyalty": "忠诚奖励",
    "Partnership DLC": "联动 DLC",
    "Preorder Bonus": "预购奖励",
    "Seasonal": "季节赛",
    "Time Attack Car Pack": "计时挑战车辆包",
    "VIP": "VIP",
    "Welcome Pack": "欢迎包",
    "Wheelspin": "抽奖",
    "Barn Find": "车房宝物",
    "Treasure Car": "宝藏车",
    "Wristband": "腕带奖励",
    "Unobtainable": "暂时无法获得"
  };
  if (exact[text]) return exact[text];
  return translateSource(text);
}

async function loadCollection() {
  const localCollection = loadCollectionFromLocalStorage();
  const deviceCollection = localCollection || await loadCollectionFromDefaultFile();
  if (!window.fh6CollectionSync) return deviceCollection;

  const remoteCollection = await window.fh6CollectionSync.loadRemote();
  if (!remoteCollection) return deviceCollection;

  state.cloudAvailable = true;
  const remote = normalizeCollection(remoteCollection);
  const merged = normalizeCollection(window.fh6CollectionSync.mergeCollections(deviceCollection, remote));
  try {
    window.localStorage.setItem(LOCAL_COLLECTION_KEY, `${JSON.stringify(merged, null, 2)}\n`);
  } catch {
    // The shared copy remains authoritative when local storage is unavailable.
  }
  if (JSON.stringify(merged) !== JSON.stringify(remote)) {
    window.fh6CollectionSync.queueSave(merged, 0);
  }
  return merged;
}

function loadCollectionFromLocalStorage() {
  try {
    const text = window.localStorage.getItem(LOCAL_COLLECTION_KEY);
    if (!text) return null;
    return normalizeCollection(JSON.parse(text));
  } catch (error) {
    console.warn("local collection not loaded:", error);
    return null;
  }
}

async function loadCollectionFromDefaultFile() {
  try {
    const response = await fetch(`${COLLECTION_FILE}?v=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) return createEmptyCollection();
    const text = await response.text();
    if (!text.trim()) return createEmptyCollection();
    return normalizeCollection(JSON.parse(text));
  } catch (error) {
    console.warn("collection.json not loaded:", error);
    return createEmptyCollection();
  }
}

async function loadImageIndex() {
  const map = new Map();
  const hasManifest = await loadImageManifest(map);
  if (!hasManifest) await loadDirectoryImageIndex(map);
  return map;
}

async function loadImageManifest(map) {
  try {
    const response = await fetch(`./images/cars/manifest.json?v=${ASSET_VERSION}`, { cache: "force-cache" });
    if (!response.ok) return false;
    const value = await response.json();
    const files = Array.isArray(value) ? value : value.images;
    if (!Array.isArray(files)) return false;
    files.forEach(fileName => addImageToMap(map, fileName));
    return true;
  } catch (error) {
    console.warn("image manifest not loaded:", error);
    return false;
  }
}

async function loadDirectoryImageIndex(map) {
  try {
    const response = await fetch(`./images/cars/?v=${ASSET_VERSION}`, { cache: "force-cache" });
    if (!response.ok) return;
    const html = await response.text();
    const matches = html.matchAll(/href="([^"]+)"/gi);
    for (const match of matches) {
      addImageToMap(map, match[1]);
    }
  } catch (error) {
    console.warn("image directory index not loaded:", error);
  }
}

function addImageToMap(map, fileName) {
  const cleanName = decodeURIComponent(String(fileName || ""))
    .split("/")
    .pop()
    .split("?")[0]
    .split("#")[0];
  const dotIndex = cleanName.lastIndexOf(".");
  if (dotIndex <= 0) return;

  const baseName = cleanName.slice(0, dotIndex);
  const extension = cleanName.slice(dotIndex + 1).toLowerCase();
  if (!IMAGE_EXTENSIONS.includes(extension)) return;

  map.set(baseName, `./images/cars/${encodeURIComponent(cleanName)}`);
}

function cleanCsvText(value) {
  return String(value ?? "").trim();
}

function createEmptyCollection() {
  return {
    version: COLLECTION_SCHEMA_VERSION,
    updatedAt: null,
    cars: {}
  };
}

function normalizeCollection(value) {
  const collection = createEmptyCollection();
  if (!value || typeof value !== "object") return collection;
  collection.version = Math.max(COLLECTION_SCHEMA_VERSION, Number(value.version) || 1);
  collection.updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : null;
  collection.cars = {};
  if (value.cars && typeof value.cars === "object") {
    for (const [id, car] of Object.entries(value.cars)) {
      if (car === true) {
        collection.cars[id] = { owned: true, setups: normalizeCarSetups([], true) };
      } else if (car && typeof car === "object") {
        collection.cars[id] = {
          owned: car.owned === true,
          intro: typeof car.intro === "string" ? car.intro : "",
          deleted: car.deleted === true,
          ownedAt: typeof car.ownedAt === "string" ? car.ownedAt : "",
          modifiedAt: typeof car.modifiedAt === "string" ? car.modifiedAt : "",
          setups: normalizeCarSetups(car.setups, car.owned === true)
        };
      }
    }
  }
  return collection;
}

function normalizeCarSetups(value, owned = false) {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set();
  const setups = source.flatMap((item, index) => {
    const setup = typeof item === "string" ? { label: item } : item;
    if (!setup || typeof setup !== "object") return [];
    let id = cleanCsvText(setup.id) || `setup-${index + 1}`;
    while (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    return [{
      id,
      label: cleanCsvText(setup.label) || getDefaultSetupLabel(index),
      createdAt: typeof setup.createdAt === "string" ? setup.createdAt : "",
      modifiedAt: typeof setup.modifiedAt === "string" ? setup.modifiedAt : ""
    }];
  });
  if (!setups.length && owned) {
    setups.push({ id: "setup-default", label: getDefaultSetupLabel(0), createdAt: "", modifiedAt: "" });
  }
  return setups;
}

function getDefaultSetupLabel(index) {
  const numerals = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  return `车辆${numerals[index] || index + 1}`;
}

function isDefaultSetupLabel(label, index) {
  const normalized = cleanCsvText(label).replace(/\s+/gu, "");
  if (!normalized) return true;
  const numeral = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"][index];
  return normalized === `车辆${numeral || index + 1}` || normalized === `车辆${index + 1}`;
}

function populateFilters() {
  renderMakeFilterButton();
  renderMakeOptions();
  renderFilterButtons();
}

function uniqueSorted(key) {
  return [...new Set(state.cars.map(car => car[key]).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true }));
}

function getMakeOptions() {
  const eligibleCars = getInterfaceEligibleCars();
  const counts = new Map();
  eligibleCars.forEach(car => {
    if (!car.make) return;
    counts.set(car.make, (counts.get(car.make) || 0) + 1);
  });

  return [...counts.keys()].sort((left, right) => left.localeCompare(right, "zh-CN", { numeric: true })).map(make => ({
    make,
    label: formatMakeDisplay(make),
    count: counts.get(make) || 0
  }));
}

function renderMakeFilterButton() {
  const { make } = state.filters;
  const eligibleCars = getInterfaceEligibleCars();
  const totalMakes = new Set(eligibleCars.map(car => car.make).filter(Boolean)).size;
  els.makeFilterBtn.classList.toggle("is-active", make !== "all");
  renderNativePicker("make", [
    { value: "all", label: "全部车厂" },
    ...getMakeOptions().map(option => ({ value: option.make, label: `${option.label}（${option.count}）` }))
  ], value => value === make);
  if (make === "all") {
    els.makeFilterText.textContent = "全部车厂";
    els.makeFilterMeta.textContent = totalMakes ? `${totalMakes} 个车厂` : "All Makes";
    return;
  }

  els.makeFilterText.textContent = formatMakeDisplay(make);
  els.makeFilterMeta.textContent = `${eligibleCars.filter(car => car.make === make).length} 辆车`;
}

function renderMakeOptions(selectedMake = state.filters.make) {
  const options = getMakeOptions();
  const allButton = renderMakeOption({
    make: "all",
    label: "全部车厂",
    count: getInterfaceEligibleCars().length
  }, selectedMake);

  const optionButtons = options.map(option => renderMakeOption({
    make: option.make,
    label: option.label,
    count: option.count
  }, selectedMake));

  els.makeList.innerHTML = [allButton, ...optionButtons].join("");
}

function renderMakeOption(option, selectedMake) {
  const selected = selectedMake === option.make;
  return `
    <button class="make-option filter-option-row" type="button" data-make-value="${escapeHtml(option.make)}" aria-pressed="${selected}">
      <span class="make-option-name">
        <strong>${escapeHtml(option.label)}</strong>
      </span>
      <span class="filter-option-check is-hidden" aria-hidden="true">
        <svg viewBox="0 0 18 18"><path d="M4.2 9.2 7.4 12.4 13.9 5.8"></path></svg>
      </span>
    </button>
  `;
}

function openMakeDialog() {
  state.makeDialogSnapshot = state.filters.make;
  state.makeDialogTouched = false;
  renderMakeOptions("all");
  if (typeof els.makeDialog.showModal === "function") {
    els.makeDialog.showModal();
  } else {
    els.makeDialog.setAttribute("open", "");
  }
}

function closeMakeDialog() {
  if (!state.makeDialogTouched && state.makeDialogSnapshot !== null) {
    state.filters.make = state.makeDialogSnapshot;
    render();
  }
  state.makeDialogSnapshot = null;
  state.makeDialogTouched = false;
  if (typeof els.makeDialog.close === "function" && els.makeDialog.open) {
    els.makeDialog.close();
    return;
  }
  els.makeDialog.removeAttribute("open");
}

function bindOptionRail(list) {
  const snapQuery = window.matchMedia("(min-width: 761px)");
  let settleTimer = 0;
  let snapTimer = 0;
  let isSnapping = false;

  const cancelSnap = () => {
    clearTimeout(snapTimer);
    if (!isSnapping) return;
    isSnapping = false;
    list.scrollTo({ top: list.scrollTop, behavior: "auto" });
  };

  const scheduleSnap = () => {
    if (!snapQuery.matches) return;
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => snapOptionRail(list, () => {
      isSnapping = true;
      clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => { isSnapping = false; }, 180);
    }), 110);
  };

  list.addEventListener("wheel", () => {
    cancelSnap();
    scheduleSnap();
  }, { passive: true });

  list.addEventListener("scroll", () => {
    if (!isSnapping) scheduleSnap();
  }, { passive: true });

  snapQuery.addEventListener?.("change", () => {
    clearTimeout(settleTimer);
    if (!snapQuery.matches) cancelSnap();
  });
}

function snapOptionRail(list, onStart) {
  const options = [...list.querySelectorAll(":scope > .make-option")];
  if (!options.length) return;

  const listRect = list.getBoundingClientRect();
  const paddingTop = Number.parseFloat(getComputedStyle(list).paddingTop) || 0;
  const anchor = list.scrollTop + paddingTop;
  const rowPositions = [...new Set(options.map(option => (
    Math.round(option.getBoundingClientRect().top - listRect.top + list.scrollTop)
  )))];
  const nearest = rowPositions.reduce((best, position) => (
    Math.abs(position - anchor) < Math.abs(best - anchor) ? position : best
  ), rowPositions[0]);
  const target = Math.max(0, nearest - paddingTop);
  if (Math.abs(target - list.scrollTop) < 1) return;

  onStart();
  list.scrollTo({
    top: target,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
  });
}

function setMakeFilter(make) {
  state.filters.make = make || "all";
  state.makeDialogTouched = true;
  renderMakeFilterButton();
  render();
  closeMakeDialog();
}

function getFilterConfig(key) {
  const configs = {
    owned: { title: "收藏状态", allLabel: "全部", options: OWNED_OPTIONS },
    rarity: { title: "稀有度", allLabel: "全部稀有度", options: makeValueOptions("rarity", translateRarity) },
    carType: { title: "车型分类", allLabel: "全部车型分类", options: makeValueOptions("carType", translateCarType) },
    era: { title: "年代", allLabel: "全部年代", options: makeValueOptions("era") },
    group: { title: "性能等级", allLabel: "全部性能等级", options: makeValueOptions("group") },
    drivetrain: { title: "驱动方式", allLabel: "全部驱动方式", options: makeValueOptions("drivetrain", translateDrivetrain) },
    country: { title: "国家", allLabel: "全部国家", options: makeValueOptions("country", formatCountry) },
    source: { title: "获取途径", allLabel: "全部获取途径", options: getSourceFilterOptions() },
    sort: { title: "排序", allLabel: "随机排序", options: SORT_OPTIONS }
  };
  return configs[key];
}

function makeValueOptions(key, translator = value => value) {
  return uniqueSorted(key).map(value => ({ value, label: translator(value) }));
}

function getSourceFilterOptions() {
  const map = new Map();
  state.cars.forEach(car => {
    (car.sourceItems || []).forEach(item => {
      if (!map.has(item.value)) map.set(item.value, translateSourceItem(item.value));
    });
  });
  return [...map.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "zh-CN", { numeric: true }));
}

// On phones each picker button is covered by a transparent native <select>,
// so a tap opens the system menu (iOS/Android) instead of the filter dialog.
// Visibility is CSS-only (max-width: 640px); desktop keeps the dialogs.
function setupNativePickers() {
  els.nativePickers = new Map();
  const pickers = [
    ...els.filterButtons.map(button => [button.dataset.filterPicker, button]),
    ["make", els.makeFilterBtn]
  ];
  pickers.forEach(([key, button]) => {
    const wrap = document.createElement("span");
    wrap.className = "native-picker-wrap";
    button.replaceWith(wrap);
    wrap.append(button);
    const select = document.createElement("select");
    select.className = "native-picker-select";
    select.multiple = MULTI_FILTER_KEYS.has(key);
    select.setAttribute("aria-label", key === "make" ? "车厂" : getFilterConfig(key)?.title || key);
    select.addEventListener("change", () => applyNativePicker(key, select));
    wrap.append(select);
    els.nativePickers.set(key, select);
  });
}

function applyNativePicker(key, select) {
  if (key === "make") {
    state.filters.make = select.value || "all";
  } else if (select.multiple) {
    state.filters[key] = [...select.selectedOptions].map(option => option.value);
  } else {
    state.filters[key] = key === "sort" ? select.value || "random" : select.value;
    if (key === "sort") {
      if (state.filters.sort === "random") refreshRandomOrder();
      else state.randomOrder.clear();
    }
  }
  render();
}

function renderNativePicker(key, options, isSelected) {
  const select = els.nativePickers?.get(key);
  // Leave the open menu alone; it already reflects the user's own picks.
  if (!select || document.activeElement === select) return;
  select.innerHTML = options.map(option => (
    `<option value="${escapeHtml(option.value)}"${isSelected(option.value) ? " selected" : ""}>${escapeHtml(option.label)}</option>`
  )).join("");
}

function renderFilterButtons() {
  els.filterButtons.forEach(button => {
    const key = button.dataset.filterPicker;
    const config = getFilterConfig(key);
    if (!config) return;
    renderFilterNativePicker(key, config);
    const value = state.filters[key];
    const active = key === "sort"
      ? value !== "random"
      : Array.isArray(value) ? value.length > 0 : Boolean(value);
    button.classList.toggle("is-active", active);
    button.innerHTML = `
      <strong>${escapeHtml(getFilterLabel(key, value))}</strong>
      <small>${escapeHtml(getFilterMeta(key))}</small>
    `;
  });
}

function renderFilterNativePicker(key, config) {
  const value = state.filters[key];
  if (MULTI_FILTER_KEYS.has(key)) {
    const selected = new Set(Array.isArray(value) ? value : []);
    renderNativePicker(key, config.options, optionValue => selected.has(optionValue));
    return;
  }
  const options = key === "sort" ? config.options : [{ value: "", label: config.allLabel }, ...config.options];
  renderNativePicker(key, options, optionValue => optionValue === (value || (key === "sort" ? "random" : "")));
}

function getFilterLabel(key, value) {
  const config = getFilterConfig(key);
  if (!config) return "全部";
  if (key === "sort") {
    const match = config.options.find(option => option.value === value);
    return match?.label || config.allLabel;
  }
  if (!MULTI_FILTER_KEYS.has(key)) {
    if (!value) return config.allLabel;
    return config.options.find(option => option.value === value)?.label || value;
  }
  const values = Array.isArray(value) ? value : [];
  if (!values.length) return config.allLabel;
  if (values.length === 1) {
    return config.options.find(option => option.value === values[0])?.label || values[0];
  }
  return `已选 ${values.length} 项`;
}

function getFilterMeta(key) {
  const labels = {
    owned: "收藏状态",
    rarity: "稀有度",
    carType: "车型分类",
    era: "年代",
    group: "性能等级",
    drivetrain: "驱动方式",
    country: "国家",
    source: "获取途径",
    sort: "排序"
  };
  return labels[key] || "筛选";
}

function openFilterDialog(key) {
  const config = getFilterConfig(key);
  if (!config) return;
  els.filterDialog.dataset.filterKey = key;
  els.filterDialog.classList.toggle("is-attribute-filter", key !== "sort");
  els.filterDialog.classList.toggle("is-sort-filter", key === "sort");
  els.filterDialogTitle.textContent = config.title;
  els.filterDialogHint.textContent = MULTI_FILTER_KEYS.has(key) ? "可多选" : "单选";
  state.filterDialogSnapshot = cloneFilterValue(state.filters[key]);
  state.filterDialogSelection = emptyFilterValue(key);
  state.filterDialogTouched = false;
  renderFilterOptions(key, state.filterDialogSelection);
  if (typeof els.filterDialog.showModal === "function") {
    els.filterDialog.showModal();
  } else {
    els.filterDialog.setAttribute("open", "");
  }
}

function closeFilterDialog() {
  const key = els.filterDialog.dataset.filterKey;
  if (!state.filterDialogTouched && key && state.filterDialogSnapshot !== null) {
    state.filters[key] = cloneFilterValue(state.filterDialogSnapshot);
    render();
  }
  state.filterDialogSnapshot = null;
  state.filterDialogSelection = null;
  state.filterDialogTouched = false;
  if (typeof els.filterDialog.close === "function" && els.filterDialog.open) {
    els.filterDialog.close();
    return;
  }
  els.filterDialog.removeAttribute("open");
}

function renderFilterOptions(key, value = state.filters[key]) {
  const config = getFilterConfig(key);
  const multiple = MULTI_FILTER_KEYS.has(key);
  if (multiple) {
    const selected = new Set(Array.isArray(value) ? value : []);
    els.filterList.innerHTML = [
      renderFilterOption({ value: "__all", label: config.allLabel }, selected.size === 0),
      ...config.options.map(option => renderFilterOption(option, selected.has(option.value)))
    ].join("");
    return;
  }

  const options = key === "sort"
    ? config.options
    : [{ value: "__all", label: config.allLabel }, ...config.options];
  els.filterList.innerHTML = options.map(option => (
    renderFilterOption(option, option.value === (value || "__all"))
  )).join("");
}

function renderFilterOption(option, selected) {
  return `
    <button class="make-option filter-option-row" type="button" data-filter-value="${escapeHtml(option.value)}" aria-pressed="${selected}">
      <span class="make-option-name">
        <strong>${escapeHtml(option.label)}</strong>
      </span>
      <span class="filter-option-check${selected ? " is-checked" : ""}" aria-hidden="true">
        <svg viewBox="0 0 18 18"><path d="M4.2 9.2 7.4 12.4 13.9 5.8"></path></svg>
      </span>
    </button>
  `;
}

function setFilterValue(key, value) {
  if (!key) return;
  state.filterDialogTouched = true;
  if (MULTI_FILTER_KEYS.has(key)) {
    const previousScrollTop = els.filterList.scrollTop;
    const selected = new Set(Array.isArray(state.filterDialogSelection) ? state.filterDialogSelection : []);
    if (value === "__all") selected.clear();
    else if (selected.has(value)) selected.delete(value);
    else selected.add(value);
    state.filterDialogSelection = [...selected];
    state.filters[key] = [...state.filterDialogSelection];
    renderFilterButtons();
    renderFilterOptions(key, state.filterDialogSelection);
    els.filterList.scrollTop = previousScrollTop;
    render();
    return;
  }

  state.filterDialogSelection = key === "sort"
    ? value || "random"
    : value === "__all" ? "" : value;
  state.filters[key] = state.filterDialogSelection;
  if (key === "sort") {
    if (state.filters.sort === "random") refreshRandomOrder();
    else state.randomOrder.clear();
  }
  renderFilterButtons();
  render();
  closeFilterDialog();
}

function cloneFilterValue(value) {
  return Array.isArray(value) ? [...value] : value;
}

function emptyFilterValue(key) {
  return MULTI_FILTER_KEYS.has(key) ? [] : key === "sort" ? "random" : "";
}

function render() {
  renderStats();
  renderMakeFilterButton();
  renderFilterButtons();
  renderSearchResults();
}

function renderSearchResults() {
  const cars = getVisibleCars();
  const cards = expandOwnedSetupCards(cars);
  els.visibleCount.textContent = cards.length === cars.length
    ? `${cars.length} 辆`
    : `${cars.length} 辆 · ${cards.length} 个调教`;
  renderCars(cards);
}

function expandOwnedSetupCards(cars) {
  if (!isOwnedOnlyFilterActive()) return cars;
  return cars.flatMap(car => {
    const entry = state.collection.cars[car.id] || {};
    const setups = normalizeCarSetups(entry.setups, entry.owned === true);
    if (!setups.length) return [{ ...car, hideOwnedFlag: true }];
    return setups.map((setup, index) => ({
      ...car,
      cardSetup: { ...setup, hideLabel: isDefaultSetupLabel(setup.label, index) },
      ...(setups.length === 1 ? { hideOwnedFlag: true } : {})
    }));
  });
}

function isOwnedOnlyFilterActive() {
  const selected = Array.isArray(state.filters.owned) ? state.filters.owned : [];
  return selected.length > 0 &&
    !selected.includes("missing") &&
    selected.some(status => status === "owned" || status === "duplicate");
}

function renderStats() {
  const eligibleCars = getInterfaceEligibleCars();
  const total = eligibleCars.length;
  const owned = eligibleCars.filter(car => isOwned(car.id)).length;
  const percent = total ? (owned / total) * 100 : 0;
  const percentText = `${percent.toFixed(2)}%`;

  els.progressSummary.textContent = `${formatNumber(owned)} / ${formatNumber(total)} · ${percentText}`;
  els.progressFill.style.setProperty("--progress-hidden", `${Math.max(0, 100 - percent)}%`);
}

function getInterfaceEligibleCars() {
  const interfaceSettings = window.fh6InterfaceSettings || {};
  return state.cars.filter(car => {
    if (interfaceSettings.showCollabCars === false && isCollaborationCar(car)) return false;
    if (interfaceSettings.showPreorderCars === false && hasSource(car, "Preorder Bonus")) return false;
    return true;
  });
}

function getVisibleCars() {
  const { search, owned, make, rarity, carType, era, group, drivetrain, country, source, singleSource, sort } = state.filters;
  const makeAlias = MAKE_SEARCH_ALIASES[search.replace(/\s+/gu, "")] || "";
  const filtered = getInterfaceEligibleCars().filter(car => {
    const ownedStatus = isOwned(car.id) ? "owned" : "missing";
    const collectionStatuses = [ownedStatus];
    if (isDuplicateCar(car.id)) collectionStatuses.push("duplicate");
    if (sort.startsWith("owned-") && ownedStatus !== "owned") return false;
    if (owned.length && !owned.some(status => collectionStatuses.includes(status))) return false;
    if (make !== "all" && car.make !== make) return false;
    if (rarity.length && !rarity.includes(car.rarity)) return false;
    if (carType.length && !carType.includes(car.carType)) return false;
    if (era.length && !era.includes(car.era)) return false;
    if (group.length && !group.includes(car.group)) return false;
    if (drivetrain && drivetrain !== car.drivetrain) return false;
    if (country.length && !country.includes(car.country)) return false;
    if (source.length && !(car.sourceItems || []).some(item => source.includes(item.value))) return false;
    if (singleSource && getSourceMethodCount(car.sourceItems) !== 1) return false;
    if (!search) return true;
    if (makeAlias) return car.make === makeAlias;
    if (/^(?:18|19|20|21)\d0s$/i.test(search)) return false;

    const searchValues = [
      car.vehicle,
      car.fullName,
      car.make,
      translateMake(car.make),
      car.carType,
      translateCarType(car.carType),
      String(car.year ?? ""),
      car.country,
      translateCountry(car.country),
      car.sourceSearchText,
      ...normalizeCarSetups(state.collection.cars[car.id]?.setups, false).map(setup => setup.label),
      ...(Array.isArray(car.searchKeywords) ? car.searchKeywords : []),
      car.rarity,
      translateRarity(car.rarity),
      car.drivetrain,
      translateDrivetrain(car.drivetrain)
    ];
    return searchValues.some(value => matchesSearchValue(value, search));
  });

  return filtered.sort(createSorter(sort));
}

function createSorter(sort) {
  if (sort === "random") {
    if (state.randomOrder.size === 0) refreshRandomOrder();
    return (a, b) => {
      const result = (state.randomOrder.get(a.id) ?? a.index) - (state.randomOrder.get(b.id) ?? b.index);
      return result === 0 ? a.index - b.index : result;
    };
  }

  const [field, direction] = sort.split("-");

  return (a, b) => {
    let result = 0;
    if (field === "vehicle") {
      const aName = getDisplayCarName(a);
      const bName = getDisplayCarName(b);
      result = aName.localeCompare(bName, "en", { numeric: true });
      if (direction === "desc") result *= -1;
    } else if (field === "price") {
      result = compareNullableNumber(getSortablePrice(a), getSortablePrice(b), direction);
    } else if (field === "owned") {
      result = compareNullableNumber(getOwnedTimestamp(a.id), getOwnedTimestamp(b.id), direction);
    } else {
      result = compareNullableNumber(a[field], b[field], direction);
    }
    return result === 0 ? a.index - b.index : result;
  };
}

function refreshRandomOrder() {
  state.randomOrder = new Map(shuffle(state.cars).map((car, index) => [car.id, index]));
}

function compareNullableNumber(a, b, direction) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === "desc" ? b - a : a - b;
}

function getSortablePrice(car) {
  return car.price;
}

function getOwnedTimestamp(carId) {
  const entry = state.collection.cars[carId];
  if (entry?.owned !== true) return null;
  const timestamp = Date.parse(entry.ownedAt || entry.modifiedAt || "");
  return Number.isFinite(timestamp) ? timestamp : null;
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function renderCars(cars) {
  clearPerformanceHover();
  hideSeasonalSourceTooltip();
  const renderToken = ++state.carRenderToken;
  if (!cars.length) {
    els.vehicleGrid.innerHTML = `<p class="empty-state">没有符合条件的车辆。</p>`;
    return;
  }

  const batchSize = 72;
  if (cars.length <= batchSize * 2) {
    els.vehicleGrid.innerHTML = cars.map(renderCarCard).join("");
    queuePhotoLoading();
    return;
  }

  els.vehicleGrid.replaceChildren();
  let offset = 0;
  const appendBatch = () => {
    if (renderToken !== state.carRenderToken) return;
    const template = document.createElement("template");
    template.innerHTML = cars.slice(offset, offset + batchSize).map(renderCarCard).join("");
    els.vehicleGrid.append(template.content);
    offset += batchSize;
    if (offset < cars.length) {
      window.requestAnimationFrame(appendBatch);
      return;
    }
    queuePhotoLoading();
  };
  appendBatch();
}

function renderCarCard(car) {
  const owned = isOwned(car.id);
  const justOwned = state.justOwnedIds.has(car.id);
  const setupLabel = car.cardSetup?.hideLabel ? "" : cleanCsvText(car.cardSetup?.label);
  const rarityClass = `rarity-${car.rarity.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const performanceClass = `performance-${String(car.group || "unknown").toLowerCase()}`;
  const displayName = getDisplayCarName(car);
  const copyName = getCopyCarName(car);
  const photoUrl = getCarImageUrl(car);
  const imageSrc = photoUrl || PLACEHOLDER_IMAGE;
  const imageLoadedAttribute = photoUrl ? ` data-photo-loaded="true"` : "";
  const vehicleSpeech = `${displayYear(car.year)} ${car.make || ""} ${displayName}${setupLabel ? ` ${setupLabel}` : ""}`.replace(/\s+/g, " ").trim();
  const makeSpeech = car.make || "";
  const interfaceSettings = window.fh6InterfaceSettings || {};
  const identityItems = [displayYear(car.year), formatMakeDisplay(car.make)];
  if (interfaceSettings.showCountry !== false) identityItems.push(formatCountry(car.country));

  return `
    <article class="vehicle-card${owned ? " is-owned" : ""}${justOwned ? " is-just-owned" : ""}" data-car-id="${escapeHtml(car.id)}"${car.cardSetup?.id ? ` data-setup-id="${escapeHtml(car.cardSetup.id)}"` : ""} tabindex="0" aria-label="${escapeHtml(`${vehicleSpeech} 详情`)}">
      <div class="image-frame">
        <img src="${escapeHtml(imageSrc)}" data-photo-id="${escapeHtml(car.id)}" data-photo-ref-id="${escapeHtml(car.referenceId || car.id)}"${imageLoadedAttribute} loading="lazy" decoding="async" alt="${escapeHtml(vehicleSpeech)}">
        ${setupLabel
          ? `<span class="setup-card-label">${escapeHtml(setupLabel)}</span>`
          : (owned && !car.hideOwnedFlag ? '<span class="owned-flag">已收藏</span>' : "")}
        <label class="owned-toggle image-owned-toggle" aria-label="${owned ? "取消收藏" : "标记为已收藏"}">
          <input type="checkbox" data-owned-toggle data-car-id="${escapeHtml(car.id)}"${owned ? " checked" : ""}>
          <span class="owned-check" aria-hidden="true">
            <svg viewBox="0 0 18 18" focusable="false">
              <path d="M4.2 9.1 7.35 12.25 13.9 5.7"></path>
            </svg>
          </span>
        </label>
      </div>
      <div class="card-body">
        <div class="car-title-row">
          <div class="car-title">
            <h3><button class="car-name-copy-button" type="button" data-copy-car-name="${escapeHtml(copyName)}" aria-label="复制车名：${escapeHtml(copyName)}">${escapeHtml(displayName)}</button></h3>
            <p>${identityItems.map(item => escapeHtml(item)).join(" · ")}</p>
            <div class="speak-actions" aria-label="读音">
              <button class="speak-button" type="button" data-speak-text="${escapeHtml(vehicleSpeech)}" data-audio-id="${escapeHtml(car.id)}">读车型</button>
              <button class="speak-button" type="button" data-speak-text="${escapeHtml(makeSpeech)}">读车厂</button>
            </div>
          </div>
        </div>

        <div class="badge-row">
          <span class="badge">${escapeHtml(translateCarType(car.carType))}</span>
          <span class="badge ${escapeHtml(rarityClass)}">${escapeHtml(translateRarity(car.rarity))}</span>
          <span class="badge performance-badge ${escapeHtml(performanceClass)}">${escapeHtml(car.group || "-")} ${escapeHtml(formatEmpty(car.pi))}</span>
          <span class="badge drivetrain-badge">${escapeHtml(translateDrivetrain(car.drivetrain))}</span>
        </div>

        <dl class="meta-list">
          <dt>${renderPriceLabel(car)}</dt>
          <dd>${escapeHtml(formatVehiclePrice(car))}</dd>
          <dt>发动机</dt>
          <dd>${escapeHtml(car.engine || "暂无资料")}</dd>
          <dt>来源</dt>
          <dd>${renderCardSource(car)}</dd>
        </dl>
      </div>
    </article>
  `;
}

function getCarImageUrl(car) {
  return state.imageMap.get(car.referenceId) || state.imageMap.get(car.id);
}

function queuePhotoLoading() {
  const images = [...els.vehicleGrid.querySelectorAll("img[data-photo-id]")];
  if (!("IntersectionObserver" in window)) {
    images.forEach(loadCarPhoto);
    return;
  }

  if (!state.photoObserver) {
    state.photoObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        state.photoObserver.unobserve(entry.target);
        loadCarPhoto(entry.target);
      });
    }, { rootMargin: "260px" });
  } else {
    state.photoObserver.disconnect();
  }

  images.forEach(img => state.photoObserver.observe(img));
}

function loadCarPhoto(img) {
  if (img.dataset.photoLoading === "true" || img.dataset.photoLoaded === "true") return;
  img.dataset.photoLoading = "true";

  const url = state.imageMap.get(img.dataset.photoRefId) || state.imageMap.get(img.dataset.photoId);
  if (url) {
    img.src = url;
    img.dataset.photoLoaded = "true";
  } else {
    img.classList.add("image-missing");
  }

  img.dataset.photoLoading = "false";
}

function showPlaceholderImage(img) {
  if (img.classList.contains("image-missing")) return;
  img.classList.add("image-missing");
  img.src = PLACEHOLDER_IMAGE;
}

async function speakText(text, button, audioId = "") {
  const value = cleanCsvText(text);
  if (!value) return;

  if (!window.fh6Speech?.isSupported()) {
    setStatus("当前浏览器不支持读音。", "error");
    return;
  }

  try {
    setStatus("正在读音...", "ok");
    await window.fh6Speech.speak(value, {
      audioId,
      lang: "en-US",
      rate: 0.9,
      activeElement: button
    });
    setStatus("读音完成。", "ok");
  } catch (error) {
    console.warn("speech failed:", error);
    setStatus("浏览器朗读不可用，请检查系统声音或浏览器权限。", "error");
  }
}

async function copyCarName(name, button) {
  const value = cleanCsvText(name);
  if (!value) return;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      copyTextFallback(value);
    }
  } catch (error) {
    console.warn("car name not copied:", error);
    try {
      copyTextFallback(value);
    } catch {
      setStatus("复制失败，请检查浏览器剪贴板权限。", "error");
    }
  }
}

function copyTextFallback(value) {
  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("readonly", "");
  input.className = "clipboard-helper";
  document.body.append(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  if (!copied) throw new Error("copy command failed");
}

function isOwned(carId) {
  return state.collection.cars[carId]?.owned === true;
}

function isDuplicateCar(carId) {
  const entry = state.collection.cars[carId];
  return normalizeCarSetups(entry?.setups, entry?.owned === true).length > 1;
}

function toggleOwned(carId, owned, options = {}) {
  const silent = options.silent === true;
  const current = state.collection.cars[carId] || {};
  const car = state.cars.find(item => item.id === carId);
  const modifiedAt = new Date().toISOString();
  if (owned) {
    const setups = normalizeCarSetups(current.setups, true);
    state.collection.cars[carId] = {
      ...current,
      owned: true,
      deleted: false,
      ownedAt: current.ownedAt || modifiedAt,
      modifiedAt,
      setups
    };
    if (!silent) {
      state.justOwnedIds.add(carId);
      showGarageValueToast(car?.price);
    }
  } else {
    const setups = normalizeCarSetups(current.setups, false);
    state.collection.cars[carId] = current.intro || setups.length
      ? { ...current, owned: false, setups, deleted: false, modifiedAt }
      : { owned: false, deleted: true, modifiedAt };
    state.justOwnedIds.delete(carId);
    clearOwnedAnimationTimer(carId);
  }

  state.collection.updatedAt = modifiedAt;
  if (silent) return;
  saveCollectionToLocalStorage();
  const ownedFilters = Array.isArray(state.filters.owned) ? state.filters.owned : [];
  const leavesCurrentFilter = ownedFilters.length > 0 && !ownedFilters.includes(owned ? "owned" : "missing");
  if (leavesCurrentFilter) {
    render();
  } else {
    renderStats();
    updateOwnedCard(carId, owned);
  }
  if (owned) scheduleOwnedAnimationClear(carId);

  setStatus(state.cloudAvailable ? "已保存，正在同步其他设备。" : "已自动保存到浏览器。", "ok");
}

function showGarageValueToast(value) {
  if (!els.garageValueToast || !els.garageValueToastAmount) return;
  const amount = Number.isFinite(value) ? value : 0;
  els.garageValueToastAmount.textContent = `+${formatPrice(amount)}`;
  clearTimeout(state.valueToastTimer);
  els.garageValueToast.classList.remove("is-visible");
  void els.garageValueToast.offsetWidth;
  els.garageValueToast.classList.add("is-visible");
  state.valueToastTimer = setTimeout(() => {
    els.garageValueToast.classList.remove("is-visible");
  }, 1900);
}

function updateOwnedCard(carId, owned) {
  const card = els.vehicleGrid.querySelector(`[data-car-id="${CSS.escape(carId)}"]`);
  if (!card) return;

  card.classList.toggle("is-owned", owned);
  card.classList.toggle("is-just-owned", owned);
  const checkbox = card.querySelector("[data-owned-toggle]");
  if (checkbox) checkbox.checked = owned;
  const toggle = card.querySelector(".owned-toggle");
  if (toggle) toggle.setAttribute("aria-label", owned ? "取消收藏" : "标记为已收藏");
  const imageFrame = card.querySelector(".image-frame");
  const ownedFlag = imageFrame?.querySelector(".owned-flag");
  if (owned && imageFrame && !ownedFlag) {
    imageFrame.insertAdjacentHTML("beforeend", '<span class="owned-flag">已收藏</span>');
  } else if (!owned && ownedFlag) {
    ownedFlag.remove();
  }
}

function scheduleOwnedAnimationClear(carId) {
  clearOwnedAnimationTimer(carId);
  const timer = setTimeout(() => {
    state.justOwnedIds.delete(carId);
    state.ownedAnimationTimers.delete(carId);
    const card = els.vehicleGrid.querySelector(`[data-car-id="${CSS.escape(carId)}"]`);
    if (card) card.classList.remove("is-just-owned");
  }, 520);
  state.ownedAnimationTimers.set(carId, timer);
}

function clearOwnedAnimationTimer(carId) {
  const timer = state.ownedAnimationTimers.get(carId);
  if (!timer) return;
  clearTimeout(timer);
  state.ownedAnimationTimers.delete(carId);
}

function createCollectionValue() {
  const cars = {};
  for (const car of state.cars) {
    const current = state.collection.cars[car.id] || {};
    const intro = cleanCsvText(current.intro);
    const setups = normalizeCarSetups(current.setups, current.owned === true);
    if (current.owned === true || intro || setups.length || current.deleted === true) {
      cars[car.id] = {};
      if (current.owned === true) cars[car.id].owned = true;
      if (intro) cars[car.id].intro = intro;
      if (setups.length) cars[car.id].setups = setups;
      if (current.deleted === true) cars[car.id].deleted = true;
      if (current.ownedAt) cars[car.id].ownedAt = current.ownedAt;
      if (current.modifiedAt) cars[car.id].modifiedAt = current.modifiedAt;
    }
  }

  return {
    version: COLLECTION_SCHEMA_VERSION,
    updatedAt: state.collection.updatedAt || new Date().toISOString(),
    cars
  };
}

function saveCollectionToLocalStorage(options = {}) {
  const value = createCollectionValue();
  try {
    window.localStorage.setItem(LOCAL_COLLECTION_KEY, `${JSON.stringify(value, null, 2)}\n`);
  } catch (error) {
    console.warn("local collection not saved:", error);
    setStatus("当前设备的浏览器保存失败，正在尝试共享同步。", "warn");
  }
  if (options.sync !== false && window.fh6CollectionSync) {
    window.fh6CollectionSync.queueSave(value);
  }
}

function setStatus(message, tone = "warn") {
  els.statusText.textContent = message;
  els.statusStrip.classList.toggle("is-ok", tone === "ok");
  els.statusStrip.classList.toggle("is-error", tone === "error");
}

function formatNumber(value) {
  return new Intl.NumberFormat("zh-CN").format(value);
}

function translateMake(make) {
  return formatMakeDisplay(make);
}

function formatMakeDisplay(make) {
  const english = cleanCsvText(make) || "-";
  return typeof window.fh6FormatMakeName === "function"
    ? window.fh6FormatMakeName(english, window.fh6InterfaceSettings?.nameLanguage)
    : english;
}

function getDisplayCarName(car) {
  const vehicle = cleanCsvText(car.vehicle);
  const make = cleanCsvText(car.make);
  if (!make) return vehicle;
  const prefix = new RegExp(`^${escapeRegExp(make)}(?:\\s+|$)`, "i");
  return vehicle.replace(prefix, "").trim() || vehicle;
}

function getCopyCarName(car) {
  const make = cleanCsvText(car.make);
  let name = cleanCsvText(getDisplayCarName(car))
    .replace(/\b(?:Frozen|Forza)\s+Edition\b/gi, "")
    .replace(/#\s*\d+\b/g, "")
    .replace(/#/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (make) {
    const prefix = new RegExp(`^${escapeRegExp(make)}(?:\\s+|$)`, "i");
    name = name.replace(prefix, "").trim();
  }
  return [make, name].filter(Boolean).join(" ");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function translateCarType(type) {
  return CAR_TYPE_TRANSLATIONS[type] || type || "-";
}

function translateRarity(rarity) {
  return RARITY_TRANSLATIONS[rarity] || rarity || RARITY_TRANSLATIONS.UNKNOWN;
}

function translateDrivetrain(drivetrain) {
  return DRIVETRAIN_TRANSLATIONS[drivetrain] || drivetrain || "未知驱动方式";
}

function formatPrice(value) {
  if (value === null) return "-";
  return `${new Intl.NumberFormat("en-US").format(value)} CR`;
}

function getPriceLabel(car) {
  return canBuyInAutoshow(car) ? "车展价格" : "价值";
}

function renderPriceLabel(car) {
  if (canBuyInAutoshow(car)) return escapeHtml(getPriceLabel(car));
  return `<span class="value-label">价值<span class="value-info" tabindex="0" aria-label="不可在车展购买">!</span><span class="value-tooltip" role="tooltip">不可在车展购买</span></span>`;
}

function formatVehiclePrice(car) {
  return formatPrice(car.price);
}

function canBuyInAutoshow(car) {
  return (car.sourceItems || []).some(item => item.value === "Autoshow" || item.value === "Autoshow DLC");
}

function hasSource(car, source) {
  return (car.sourceItems || []).some(item => item.value === source);
}

function isCollaborationCar(car) {
  return hasSource(car, "Partnership DLC") || hasSource(car, "Promotional");
}

function displayYear(value) {
  return value === null ? "-" : String(value);
}

function formatEmpty(value) {
  return value === null || value === undefined || value === "" ? "-" : String(value);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

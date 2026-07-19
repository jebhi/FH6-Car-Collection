const CAR_DATABASE_FILE = "data/cars.json";
const IMAGE_MANIFEST_FILE = "images/cars/manifest.json";
const PLACEHOLDER_IMAGE = "images/placeholder-car.svg";

const FILTER_LABELS = {
  make: { title: "制造商", all: "全部车厂" },
  carType: { title: "车辆类型", all: "全部类型" },
  rarity: { title: "稀有度", all: "全部稀有度" },
  country: { title: "国家", all: "全部国家" },
  group: { title: "性能等级", all: "全部等级" },
  sort: { title: "排序", all: "随机排序" }
};

const SORT_OPTIONS = [
  { value: "random", label: "随机排序" },
  { value: "name-asc", label: "车名 A-Z" },
  { value: "year-desc", label: "年份新到旧" },
  { value: "year-asc", label: "年份旧到新" },
  { value: "pi-desc", label: "PI 高到低" },
  { value: "value-desc", label: "价值高到低" }
];

const MAKE_NAMES = {
  Acura: "讴歌", "Alfa Romeo": "阿尔法·罗密欧", "Aston Martin": "阿斯顿马丁",
  Audi: "奥迪", Bentley: "宾利", BMW: "宝马", Buick: "别克", Cadillac: "凯迪拉克",
  Chevrolet: "雪佛兰", Datsun: "达特桑", Dodge: "道奇", Ferrari: "法拉利", Ford: "福特",
  "Formula Drift": "漂移方程式", Honda: "本田", Hyundai: "现代", Jaguar: "捷豹",
  Koenigsegg: "科尼赛格", Lamborghini: "兰博基尼", Lancia: "蓝旗亚", "Land Rover": "路虎",
  Lexus: "雷克萨斯", Lincoln: "林肯", Lotus: "莲花", Maserati: "玛莎蒂", Mazda: "马自达",
  McLaren: "迈凯伦", "Mercedes-AMG": "梅赛德斯-AMG", "Mercedes-Benz": "梅赛德斯-奔驰",
  Mitsubishi: "三菱", Nissan: "日产", Opel: "欧宝", Pagani: "帕加尼", Peugeot: "标致",
  Polaris: "北极星", Pontiac: "庞蒂克", Porsche: "保时捷", Renault: "雷诺", Saleen: "赛麟",
  Subaru: "斯巴鲁", Toyota: "丰田", Volkswagen: "大众", Volvo: "沃尔沃", Wuling: "五菱"
};

const COUNTRY_NAMES = {
  Australia: "澳大利亚", Austria: "奥地利", Canada: "加拿大", China: "中国", Croatia: "克罗地亚",
  Denmark: "丹麦", France: "法国", Germany: "德国", Italy: "意大利", Japan: "日本", Korea: "韩国",
  Sweden: "瑞典", UK: "英国", USA: "美国"
};

const RARITY_NAMES = {
  COMMON: "普通", RARE: "稀有", EPIC: "史诗", LEGENDARY: "传奇",
  "FORZA EDITION": "极限竞速特别版", "BARN FIND": "车房宝物", "TREASURE CAR": "宝藏车",
  UNKNOWN: "未知"
};

const CAR_TYPE_NAMES = {
  Buggies: "越野沙滩车", "Classic Muscle": "经典肌肉车", "Classic Racers": "经典赛车",
  "Classic Rally": "经典拉力赛车", "Classic Sports Cars": "经典跑车", "Cult Cars": "狂热跑车",
  "Drift Cars": "漂移赛车", "Eclectic Domestics": "家庭多用车", "Extreme Track Toys": "极限赛道玩具",
  "GT Cars": "GT 赛车", "Hot Hatch": "高性能掀背车", Hypercars: "顶级超跑",
  "Modern Muscle": "现代肌肉车", "Modern Rally": "现代拉力赛车", "Modern Sports Cars": "现代跑车",
  "Modern Super Saloons": "现代超级轿车", "Modern Supercars": "现代超级跑车", Offroad: "越野车",
  "Pickups & 4x4's": "皮卡和四轮驱动车", "Rally Monsters": "拉力赛怪物", "Rare Classics": "稀有经典车",
  "Retro Hot Hatch": "复古高性能掀背车", "Retro Muscle": "复古肌肉车", "Retro Racers": "复古赛车",
  "Retro Rally": "复古拉力赛车", "Retro Sports Cars": "复古跑车", "Retro Super Saloons": "复古超级轿车",
  "Retro Supercars": "复古超级跑车", "Rods and Customs": "改装车和特制车",
  "Sports Utility Heroes": "运动型多功能英雄车", "Super GT": "超级豪华旅行车",
  "Super Hot Hatch": "超高性能掀背车", "Track Toys": "赛道玩具", "Unlimited Buggies": "无限制沙滩车",
  "Unlimited Offroad": "无限制越野车", "Utility Heroes": "多功能车", "UTV's": "全地形车"
};

const state = {
  cars: [],
  imageMap: new Map(),
  randomOrder: new Map(),
  imageLoadVersion: 0,
  activeImage: null,
  activeFilter: "",
  filters: { search: "", make: "all", carType: "all", rarity: "all", country: "all", group: "all", sort: "random" }
};

const els = {};
document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  bindEvents();
  try {
    const [database, imageMap] = await Promise.all([loadDatabase(), loadImages()]);
    state.cars = database.cars;
    state.imageMap = imageMap;
    refreshRandomOrder();
    els.catalogTotal.textContent = new Intl.NumberFormat("zh-CN").format(state.cars.length);
    render();
    setStatus(`已加载 ${state.cars.length} 辆车。`, "ok");
  } catch (error) {
    console.error(error);
    setStatus(error.message || "车辆图鉴加载失败。", "error");
    els.vehicleGrid.innerHTML = '<p class="empty-state">图鉴加载失败，请稍后重试。</p>';
  }
}

function cacheElements() {
  els.statusStrip = document.querySelector(".status-strip");
  els.statusText = document.getElementById("statusText");
  els.catalogTotal = document.getElementById("catalogTotal");
  els.searchInput = document.getElementById("searchInput");
  els.filterTriggers = [...document.querySelectorAll("[data-filter-key]")];
  els.resetFiltersBtn = document.getElementById("resetFiltersBtn");
  els.visibleCount = document.getElementById("visibleCount");
  els.vehicleGrid = document.getElementById("vehicleGrid");
  els.filterDialog = document.getElementById("filterDialog");
  els.filterDialogTitle = document.getElementById("filterDialogTitle");
  els.filterList = document.getElementById("filterList");
  els.closeFilterBtn = document.getElementById("closeFilterBtn");
  els.copyToast = document.getElementById("copyToast");
}

function bindEvents() {
  els.searchInput.addEventListener("input", () => {
    state.filters.search = els.searchInput.value.trim().toLowerCase();
    render();
  });
  els.filterTriggers.forEach(button => button.addEventListener("click", () => openFilter(button.dataset.filterKey)));
  els.filterList.addEventListener("click", event => {
    const option = event.target.closest("[data-filter-value]");
    if (!option || !state.activeFilter) return;
    state.filters[state.activeFilter] = option.dataset.filterValue;
    if (state.activeFilter === "sort" && option.dataset.filterValue === "random") refreshRandomOrder();
    closeFilter();
    updateFilterTriggers();
    render();
  });
  els.closeFilterBtn.addEventListener("click", closeFilter);
  els.filterDialog.addEventListener("click", event => {
    if (event.target === els.filterDialog) closeFilter();
  });
  els.resetFiltersBtn.addEventListener("click", resetFilters);
  els.vehicleGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-copy-name]");
    if (button) copyCarName(button.dataset.copyName);
  });
}

async function loadDatabase() {
  const response = await fetch(`${CAR_DATABASE_FILE}?v=20260719b`, { cache: "force-cache" });
  if (!response.ok) throw new Error("无法读取车辆数据库。");
  const database = await response.json();
  if (!Array.isArray(database?.cars)) throw new Error("车辆数据库格式无效。");
  return database;
}

async function loadImages() {
  const response = await fetch(`${IMAGE_MANIFEST_FILE}?v=20260719b`, { cache: "force-cache" });
  if (!response.ok) throw new Error("无法读取车辆图片清单。");
  const manifest = await response.json();
  const map = new Map();
  (Array.isArray(manifest) ? manifest : manifest.images || []).forEach(fileName => {
    const name = String(fileName || "").split("/").pop();
    const dot = name.lastIndexOf(".");
    if (dot > 0) map.set(name.slice(0, dot), `images/cars/${encodeURIComponent(name)}`);
  });
  return map;
}

function refreshRandomOrder() {
  state.randomOrder = new Map(shuffle(state.cars).map((car, index) => [car.id, index]));
}

function render() {
  cancelSequentialImageLoading();
  const cars = getVisibleCars();
  els.visibleCount.textContent = `${new Intl.NumberFormat("zh-CN").format(cars.length)} 辆`;
  if (!cars.length) {
    els.vehicleGrid.innerHTML = '<p class="empty-state">没有符合条件的车辆。</p>';
    return;
  }
  els.vehicleGrid.innerHTML = cars.map(renderCar).join("");
  void loadImagesSequentially(state.imageLoadVersion);
}

function cancelSequentialImageLoading() {
  state.imageLoadVersion += 1;
  if (state.activeImage) {
    state.activeImage.src = PLACEHOLDER_IMAGE;
    state.activeImage = null;
  }
}

async function loadImagesSequentially(version) {
  const images = [...els.vehicleGrid.querySelectorAll("img[data-image-src]")];
  for (const image of images) {
    if (version !== state.imageLoadVersion) return;
    state.activeImage = image;
    await loadSingleImage(image);
    if (state.activeImage === image) state.activeImage = null;
  }
}

function loadSingleImage(image) {
  return new Promise(resolve => {
    const source = image.dataset.imageSrc;
    if (!source) {
      resolve();
      return;
    }

    let settled = false;
    const finish = loaded => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      image.removeEventListener("load", handleLoad);
      image.removeEventListener("error", handleError);
      image.fetchPriority = "low";
      if (!loaded) {
        image.src = PLACEHOLDER_IMAGE;
        image.classList.add("image-missing");
      }
      resolve();
    };
    const handleLoad = () => finish(true);
    const handleError = () => finish(false);
    const timeout = window.setTimeout(() => finish(false), 15000);

    image.addEventListener("load", handleLoad, { once: true });
    image.addEventListener("error", handleError, { once: true });
    image.loading = "eager";
    image.fetchPriority = "high";
    image.src = source;
  });
}

function getVisibleCars() {
  const filters = state.filters;
  const cars = state.cars.filter(car => {
    if (filters.make !== "all" && car.make !== filters.make) return false;
    if (filters.carType !== "all" && car.carType !== filters.carType) return false;
    if (filters.rarity !== "all" && car.rarity !== filters.rarity) return false;
    if (filters.country !== "all" && car.country !== filters.country) return false;
    if (filters.group !== "all" && car.group !== filters.group) return false;
    if (!filters.search) return true;
    const source = [car.collection, car.addOns, car.origin].filter(Boolean).join(" ");
    return [car.fullName, car.vehicle, car.make, car.year, car.country, car.carType, car.group, source]
      .join(" ").toLowerCase().includes(filters.search);
  });
  return cars.sort((left, right) => compareCars(left, right, filters.sort));
}

function compareCars(left, right, sort) {
  if (sort === "name-asc") return left.fullName.localeCompare(right.fullName, "en", { numeric: true });
  if (sort === "year-desc") return nullableNumber(right.year, left.year);
  if (sort === "year-asc") return nullableNumber(left.year, right.year);
  if (sort === "pi-desc") return nullableNumber(right.pi, left.pi);
  if (sort === "value-desc") return nullableNumber(right.value, left.value);
  return (state.randomOrder.get(left.id) || 0) - (state.randomOrder.get(right.id) || 0);
}

function nullableNumber(left, right) {
  if (!Number.isFinite(left) && !Number.isFinite(right)) return 0;
  if (!Number.isFinite(left)) return 1;
  if (!Number.isFinite(right)) return -1;
  return left - right;
}

function renderCar(car) {
  const image = state.imageMap.get(car.id) || state.imageMap.get(car.catalogId) || PLACEHOLDER_IMAGE;
  const queuedImage = image === PLACEHOLDER_IMAGE ? "" : ` data-image-src="${escapeHtml(image)}"`;
  const model = removeMakePrefix(car.vehicle, car.make);
  const rarityClass = `rarity-${String(car.rarity || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const performanceClass = `performance-${String(car.group || "unknown").toLowerCase()}`;
  const source = translateSource([car.collection, car.addOns].filter(Boolean).join(", ") || car.origin);
  return `
    <article class="vehicle-card public-vehicle-card">
      <div class="image-frame"><img src="${PLACEHOLDER_IMAGE}"${queuedImage} decoding="async" alt="${escapeHtml(car.fullName)}"></div>
      <div class="card-body">
        <div class="car-title">
          <h3><button class="public-car-name" type="button" data-copy-name="${escapeHtml(car.fullName)}" title="点击复制完整车名">${escapeHtml(model)}</button></h3>
          <p>${escapeHtml(String(car.year || "-"))} · ${escapeHtml(formatMake(car.make))} · ${escapeHtml(formatCountry(car.country))}</p>
        </div>
        <div class="badge-row">
          <span class="badge">${escapeHtml(formatCarType(car.carType))}</span>
          <span class="badge ${escapeHtml(rarityClass)}">${escapeHtml(formatRarity(car.rarity))}</span>
          <span class="badge performance-badge ${escapeHtml(performanceClass)}">${escapeHtml(car.group || "-")} ${escapeHtml(car.pi ?? "-")}</span>
          ${car.drivetrain ? `<span class="badge drivetrain-badge">${escapeHtml(car.drivetrain)}</span>` : ""}
        </div>
        <dl class="meta-list">
          <dt>${isAutoshow(car) ? "车展价格" : "价值"}</dt><dd>${escapeHtml(formatCredits(car.value))}</dd>
          <dt>来源</dt><dd>${escapeHtml(source || "-")}</dd>
        </dl>
      </div>
    </article>`;
}

function openFilter(key) {
  state.activeFilter = key;
  els.filterDialogTitle.textContent = FILTER_LABELS[key].title;
  const selected = state.filters[key];
  const options = key === "sort" ? SORT_OPTIONS : getOptions(key);
  const allOption = key === "sort" ? [] : [{ value: "all", label: FILTER_LABELS[key].all, count: state.cars.length }];
  els.filterList.innerHTML = [...allOption, ...options].map(option => `
    <button class="public-filter-option${selected === option.value ? " is-selected" : ""}" type="button" data-filter-value="${escapeHtml(option.value)}">
      <span>${escapeHtml(option.label)}</span>
      ${Number.isFinite(option.count) ? `<small>${option.count}</small>` : ""}
      <i aria-hidden="true">✓</i>
    </button>`).join("");
  if (typeof els.filterDialog.showModal === "function") els.filterDialog.showModal();
  else els.filterDialog.setAttribute("open", "");
}

function closeFilter() {
  if (typeof els.filterDialog.close === "function" && els.filterDialog.open) els.filterDialog.close();
  else els.filterDialog.removeAttribute("open");
  state.activeFilter = "";
}

function getOptions(key) {
  const counts = new Map();
  state.cars.forEach(car => {
    const value = car[key];
    if (value) counts.set(value, (counts.get(value) || 0) + 1);
  });
  return [...counts.entries()].map(([value, count]) => ({ value, count, label: formatFilterValue(key, value) }))
    .sort((left, right) => left.label.localeCompare(right.label, "zh-CN", { numeric: true }));
}

function formatFilterValue(key, value) {
  if (key === "make") return formatMake(value);
  if (key === "carType") return formatCarType(value);
  if (key === "rarity") return formatRarity(value);
  if (key === "country") return formatCountry(value);
  return value;
}

function updateFilterTriggers() {
  els.filterTriggers.forEach(button => {
    const key = button.dataset.filterKey;
    const value = state.filters[key];
    const label = value === "all" || (key === "sort" && value === "random")
      ? FILTER_LABELS[key].all
      : (key === "sort" ? SORT_OPTIONS.find(option => option.value === value)?.label : formatFilterValue(key, value));
    button.querySelector("strong").textContent = label || FILTER_LABELS[key].all;
    button.classList.toggle("is-active", value !== "all" && !(key === "sort" && value === "random"));
  });
}

function resetFilters() {
  state.filters = { search: "", make: "all", carType: "all", rarity: "all", country: "all", group: "all", sort: "random" };
  els.searchInput.value = "";
  refreshRandomOrder();
  updateFilterTriggers();
  render();
}

async function copyCarName(name) {
  try {
    await navigator.clipboard.writeText(name);
    showCopyToast();
  } catch {
    const field = document.createElement("textarea");
    field.value = name;
    field.setAttribute("readonly", "");
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
    showCopyToast();
  }
}

function showCopyToast() {
  els.copyToast.classList.remove("is-visible");
  void els.copyToast.offsetWidth;
  els.copyToast.classList.add("is-visible");
  window.setTimeout(() => els.copyToast.classList.remove("is-visible"), 1200);
}

function removeMakePrefix(vehicle, make) {
  const safeMake = String(make || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(vehicle || "").replace(new RegExp(`^${safeMake}\\s+`, "i"), "") || vehicle;
}

function formatMake(value) { return MAKE_NAMES[value] || (value === "Rivian" ? "RIVIAN" : value || "-"); }
function formatCountry(value) { return COUNTRY_NAMES[value] || value || "-"; }
function formatRarity(value) { return RARITY_NAMES[value] || value || "未知"; }
function formatCarType(value) { return CAR_TYPE_NAMES[value] || value || "-"; }
function formatCredits(value) { return Number.isFinite(value) ? `${new Intl.NumberFormat("en-US").format(value)} CR` : "-"; }
function isAutoshow(car) { return /\bAutoshow(?:\s+DLC)?\b/i.test([car.collection, car.addOns, car.origin].filter(Boolean).join(", ")); }

function translateSource(value) {
  return String(value || "")
    .replace(/Autoshow DLC/gi, "车展（需购买对应 DLC）").replace(/Autoshow/gi, "车展")
    .replace(/Wheelspin/gi, "抽奖").replace(/Collection Journal/gi, "收藏簿")
    .replace(/Car Pass/gi, "车辆通行证").replace(/Pre-?order Bonus/gi, "预购奖励")
    .replace(/Seasonal/gi, "季节赛").replace(/Barn Find/gi, "车房宝物")
    .replace(/Treasure Car/gi, "宝藏车").replace(/Car Mastery/gi, "车辆熟练度")
    .replace(/Welcome Pack/gi, "欢迎包").replace(/Partnership DLC/gi, "联动 DLC")
    .replace(/\s*[,;]\s*/g, "、").trim();
}

function setStatus(message, tone) {
  els.statusText.textContent = message;
  els.statusStrip.classList.toggle("is-ok", tone === "ok");
  els.statusStrip.classList.toggle("is-error", tone === "error");
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

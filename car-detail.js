const CAR_DATABASE_FILE = "./data/cars.json";
const COLLECTION_FILE = "./collection.json";
const PLACEHOLDER_IMAGE = "./images/placeholder-car.svg";
const LOCAL_COLLECTION_KEY = "fh6carlist.collection";
const ASSET_VERSION = "20261116-update";
const COLLECTION_SCHEMA_VERSION = 2;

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

const state = {
  cars: [],
  car: null,
  collection: createEmptyCollection(),
  saveFeedbackTimer: null,
  embedded: false,
  cloudAvailable: false,
  radarResizeObserver: null,
  detailRequestId: null,
  seasonalSourceTrigger: null,
  seasonalTooltipRaf: 0,
  setupLabelsDirty: false
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  bindEvents();

  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    state.embedded = params.get("embedded") === "1";
    document.body.classList.toggle("is-embedded", state.embedded);
    if (state.embedded && params.get("shell") === "1" && window.parent !== window) {
      window.parent.postMessage({ type: "fh6:detail-shell-ready" }, window.location.origin);
      return;
    }
    if (!id) throw new Error("缺少车辆 ID。");

    const localCollection = loadCollectionFromLocalStorage();
    const [cars, imageMap] = await Promise.all([
      loadCars(),
      loadImageIndex()
    ]);
    state.cars = cars;
    state.car = state.cars.find(car => car.id === id);
    state.collection = localCollection || createEmptyCollection();
    if (!state.car) throw new Error("没有找到这辆车。");

    renderDetail(getCarImageUrl(state.car, imageMap));
    setStatus("车辆详情已加载。", "ok");
    void hydrateCollection();
  } catch (error) {
    console.error(error);
    setStatus(error.message || "加载失败。", "error");
  }
}

async function hydrateCollection() {
  const collection = await loadCollection();
  state.collection = collection;
  if (state.car) renderDetail(els.detailImage.currentSrc || els.detailImage.src);
}

async function showProvidedDetail(data) {
  if (!data.car?.id || !data.collection) return;
  state.detailRequestId = data.requestId;
  state.car = data.car;
  state.cars = [data.car];
  state.collection = normalizeCollection(data.collection);
  document.querySelector(".wiki-editor").open = false;
  window.scrollTo(0, 0);
  renderDetail(data.imageUrl);
  setStatus("", "ok");
  try {
    await els.detailImage.decode();
  } catch {
    if (state.detailRequestId !== data.requestId) return;
    els.detailImage.src = PLACEHOLDER_IMAGE;
  }
  if (state.detailRequestId !== data.requestId) return;
  window.parent.postMessage({ type: "fh6:detail-ready", requestId: data.requestId }, window.location.origin);
}

function cacheElements() {
  els.statusStrip = document.querySelector(".status-strip");
  els.statusText = document.getElementById("statusText");
  els.detailTitle = document.getElementById("detailTitle");
  els.detailImage = document.getElementById("detailImage");
  els.detailYear = document.getElementById("detailYear");
  els.detailName = document.getElementById("detailName");
  els.detailMake = document.getElementById("detailMake");
  els.detailOwnedToggle = document.getElementById("detailOwnedToggle");
  els.detailOwnedInput = document.getElementById("detailOwnedInput");
  els.detailList = document.getElementById("detailList");
  els.performanceRadar = document.getElementById("performanceRadar");
  els.performanceValues = document.getElementById("performanceValues");
  els.introInput = document.getElementById("introInput");
  els.introCount = document.getElementById("introCount");
  els.setupList = document.getElementById("setupList");
  els.addSetupBtn = document.getElementById("addSetupBtn");
  els.saveSetupBtn = document.getElementById("saveSetupBtn");
  els.saveIntroBtn = document.getElementById("saveIntroBtn");
  els.detailBackBtn = document.getElementById("detailBackBtn");
  els.seasonalSourceTooltip = document.createElement("div");
  els.seasonalSourceTooltip.id = "seasonalSourceTooltip";
  els.seasonalSourceTooltip.className = "seasonal-source-tooltip";
  els.seasonalSourceTooltip.hidden = true;
  els.seasonalSourceTooltip.setAttribute("role", "tooltip");
  els.seasonalSourceTooltip.setAttribute("aria-hidden", "true");
  document.body.append(els.seasonalSourceTooltip);
}

function bindEvents() {
  window.addEventListener("message", event => {
    if (!state.embedded || event.origin !== window.location.origin || event.source !== window.parent) return;
    if (event.data?.type === "fh6:show-detail") void showProvidedDetail(event.data);
  });
  els.saveIntroBtn.addEventListener("click", saveIntro);
  els.detailOwnedInput.addEventListener("change", toggleDetailOwned);
  els.introInput.addEventListener("input", updateIntroCount);
  els.addSetupBtn.addEventListener("click", addSetup);
  els.saveSetupBtn.addEventListener("click", saveSetupLabels);
  els.setupList.addEventListener("input", handleSetupLabelInput);
  els.setupList.addEventListener("click", handleSetupListClick);
  els.detailList.addEventListener("pointerover", handleSeasonalSourcePointerOver);
  els.detailList.addEventListener("pointerout", handleSeasonalSourcePointerOut);
  els.detailList.addEventListener("focusin", handleSeasonalSourceFocusIn);
  els.detailList.addEventListener("focusout", handleSeasonalSourceFocusOut);
  els.detailBackBtn.addEventListener("click", () => {
    if (state.embedded && window.parent !== window) {
      window.parent.postMessage({ type: "fh6:close-detail" }, window.location.origin);
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = "index.html";
  });
  window.addEventListener("fh6:collection-sync", event => {
    if (event.detail?.status === "available") state.cloudAvailable = true;
    if (["synced", "error"].includes(event.detail?.status)) {
      setStatus(event.detail.message, event.detail.status === "error" ? "warn" : "ok");
    }
  });
  window.addEventListener("fh6:collection-remote", event => {
    if (!event.detail?.collection || !window.fh6CollectionSync) return;
    state.collection = normalizeCollection(window.fh6CollectionSync.mergeCollections(state.collection, event.detail.collection));
    if (state.car) renderDetail(els.detailImage.currentSrc || els.detailImage.src);
  });
  window.addEventListener("fh6:settings-change", () => {
    if (state.car) renderDetail(els.detailImage.currentSrc || els.detailImage.src);
  });
}

function renderDetail(imageUrl) {
  hideSeasonalSourceTooltip();
  state.setupLabelsDirty = false;
  els.saveSetupBtn?.classList.remove("is-dirty");
  const car = state.car;
  const saved = state.collection.cars[car.id] || {};
  const defaultName = getDefaultCarName(car);
  const displayName = defaultName;
  document.title = `${displayYear(car.year)} ${formatMakeDisplay(car.make)} ${displayName}`.replace(/\s+/g, " ").trim();
  els.detailTitle.textContent = displayName;
  els.detailImage.src = imageUrl || PLACEHOLDER_IMAGE;
  els.detailImage.alt = `${displayYear(car.year)} ${car.vehicle}`;
  els.detailYear.textContent = displayYear(car.year);
  els.detailName.textContent = displayName;
  els.introInput.value = saved.intro || "";
  updateIntroCount();
  els.detailOwnedInput.checked = saved.owned === true;
  els.detailOwnedToggle.setAttribute("aria-label", saved.owned ? "取消收藏" : "标记为已收藏");
  renderSetupEditor(normalizeCarSetups(saved.setups, saved.owned === true), saved.owned === true);
  els.detailMake.textContent = formatMakeDisplay(car.make);

  const rows = [
    { label: "制造商", value: formatMakeDisplay(car.make) },
    { label: "生产年份", value: displayYear(car.year) },
    { label: "简称", value: `${car.make} ${defaultName}` },
    { label: "国家/地区", value: formatCountry(car.country) },
    { label: "初始调校等级", html: `<span class="wiki-pi">${escapeHtml(`${car.group || "-"} ${formatEmpty(car.pi)}`)}</span>` },
    { label: "车辆类型", value: translateCarType(car.carType) },
    { label: "传动方式", value: translateDrivetrain(car.drivetrain) },
    { label: "稀有度", value: translateRarity(car.rarity) },
    { label: "发动机", value: car.engine || "暂无资料" },
    { label: "价值", value: formatVehiclePrice(car) },
    { label: "解锁方式", html: renderDetailSource(car) },
    { label: "收藏状态", value: saved.owned ? "已收藏" : "未收藏" },
    { label: "季节赛历史", html: car.seasonalEvents.length
      ? car.seasonalEvents.map(event => `<p class="wiki-season">${escapeHtml(formatSeasonalEventCompact(event))}</p>`).join("")
      : "暂无记录" }
  ];

  els.detailList.innerHTML = rows.map(row => `
    <div class="wiki-row">
      <dt>${row.valueInfo ? renderValueLabel() : escapeHtml(row.label)}</dt>
      <dd>${row.html ?? escapeHtml(row.value)}</dd>
    </div>
  `).join("");
  renderPerformanceRadar(car);
}

function renderPerformanceRadar(car) {
  if (!els.performanceRadar || !els.performanceValues) return;
  const metrics = [
    { label: "车速", value: car.speed },
    { label: "起步", value: car.launch },
    { label: "加速", value: car.acceleration },
    { label: "越野", value: car.offroad },
    { label: "操控", value: car.handling },
    { label: "刹车", value: car.braking }
  ];
  els.performanceValues.innerHTML = metrics.map(metric => `
    <div>
      <dt>${escapeHtml(metric.label)}</dt>
      <dd>${Number.isFinite(metric.value) ? metric.value.toFixed(1) : "-"}</dd>
    </div>
  `).join("");

  const draw = () => drawRadarChart(els.performanceRadar, metrics);
  requestAnimationFrame(draw);
  if (!state.radarResizeObserver && "ResizeObserver" in window) {
    state.radarResizeObserver = new ResizeObserver(draw);
    state.radarResizeObserver.observe(els.performanceRadar.parentElement);
  }
}

function drawRadarChart(canvas, metrics) {
  const cssWidth = canvas.clientWidth || 200;
  const cssHeight = cssWidth;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const context = canvas.getContext("2d");
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, cssWidth, cssHeight);

  const centerX = cssWidth / 2;
  const centerY = cssHeight / 2;
  const radius = cssWidth * 0.31;
  const angles = metrics.map((_, index) => -Math.PI / 2 + (index * Math.PI * 2) / metrics.length);
  const pointAt = (angle, distance) => ({
    x: centerX + Math.cos(angle) * distance,
    y: centerY + Math.sin(angle) * distance
  });
  const drawPolygon = points => {
    context.beginPath();
    points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.closePath();
  };

  // Five rings use the same 0–10 scale as the vehicle ratings.
  context.lineWidth = 1;
  context.strokeStyle = "#c9c9ce";
  for (let level = 5; level >= 1; level -= 1) {
    drawPolygon(angles.map(angle => pointAt(angle, radius * level / 5)));
    context.stroke();
  }
  context.lineWidth = 1;
  context.strokeStyle = "#c9c9ce";
  angles.forEach(angle => {
    const point = pointAt(angle, radius);
    context.beginPath();
    context.moveTo(centerX, centerY);
    context.lineTo(point.x, point.y);
    context.stroke();
  });

  const dataPoints = metrics.map((metric, index) => {
    const normalized = Math.max(0, Math.min(10, Number(metric.value) || 0)) / 10;
    return pointAt(angles[index], radius * normalized);
  });
  drawPolygon(dataPoints);
  context.fillStyle = "rgba(180, 104, 218, 0.32)";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#b468da";
  context.stroke();
  dataPoints.forEach(point => {
    context.beginPath();
    context.arc(point.x, point.y, Math.max(1.5, cssWidth * 0.009), 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = "#b468da";
    context.stroke();
  });

  const fontSize = Math.max(9, Math.round(cssWidth * 0.068));
  const font = weight => `${weight} ${fontSize}px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  context.textBaseline = "middle";
  metrics.forEach((metric, index) => {
    const angle = angles[index];
    const cosine = Math.cos(angle);
    const value = Number.isFinite(metric.value) ? metric.value.toFixed(1) : "-";
    const point = pointAt(angle, radius + fontSize * 0.9);
    if (Math.abs(cosine) < 0.25) {
      // Top and bottom axes: label and value on one line.
      const gap = fontSize * 0.3;
      context.font = font(500);
      const labelWidth = context.measureText(metric.label).width;
      context.font = font(600);
      const valueWidth = context.measureText(value).width;
      let x = point.x - (labelWidth + gap + valueWidth) / 2;
      context.textAlign = "left";
      context.font = font(500);
      context.fillStyle = "#929298";
      context.fillText(metric.label, x, point.y);
      x += labelWidth + gap;
      context.font = font(600);
      context.fillStyle = "#b468da";
      context.fillText(value, x, point.y);
      return;
    }
    // Side axes: label above value.
    context.textAlign = cosine > 0 ? "left" : "right";
    context.font = font(500);
    context.fillStyle = "#929298";
    context.fillText(metric.label, point.x, point.y - fontSize * 0.55);
    context.font = font(600);
    context.fillStyle = "#b468da";
    context.fillText(value, point.x, point.y + fontSize * 0.6);
  });
}

function renderDetailSource(car) {
  const standardSources = (car.sourceItems || [])
    .filter(item => item.value !== "Seasonal")
    .map(item => item.label)
    .filter(Boolean);
  const text = standardSources.map(source => `<p class="wiki-source">${escapeHtml(source)}</p>`).join("");
  const seasonalSource = car.seasonalEvents?.length
    ? `<span class="seasonal-source-inline">季节赛<span class="seasonal-source-info" tabindex="0" data-seasonal-source="${escapeHtml(car.id)}" aria-label="查看季节赛详情" aria-describedby="seasonalSourceTooltip">!</span></span>`
    : "";
  return text + (seasonalSource ? `<p class="wiki-source">${seasonalSource}</p>` : "") || "-";
}

function formatSeasonalEventCompact(event) {
  const seriesMatch = cleanCsvText(event?.series).match(/^Series\s+(\d+)$/i);
  const series = seriesMatch ? `第 ${seriesMatch[1]} 系列赛` : "季节赛历史";
  const seasonNames = { Summer: "夏季", Autumn: "秋季", Winter: "冬季", Spring: "春季", "—": "" };
  const rawSeason = cleanCsvText(event?.season);
  const season = seasonNames[rawSeason] ?? rawSeason;
  const points = Number(event?.points);
  return [series, season, Number.isFinite(points) && points > 0 ? `${points} 分奖励` : ""]
    .filter(Boolean)
    .join(" · ");
}

function getSeasonalSourceTrigger(event) {
  const trigger = event.target.closest?.("[data-seasonal-source]");
  return trigger && els.detailList.contains(trigger) ? trigger : null;
}

function handleSeasonalSourcePointerOver(event) {
  if (event.pointerType && event.pointerType !== "mouse") return;
  const trigger = getSeasonalSourceTrigger(event);
  if (!trigger || event.relatedTarget && trigger.contains(event.relatedTarget) || !state.car) return;
  showSeasonalSourceTooltip(state.car, trigger);
}

function handleSeasonalSourcePointerOut(event) {
  if (event.pointerType && event.pointerType !== "mouse") return;
  const trigger = getSeasonalSourceTrigger(event);
  if (!trigger || event.relatedTarget && trigger.contains(event.relatedTarget)) return;
  hideSeasonalSourceTooltip(trigger);
}

function handleSeasonalSourceFocusIn(event) {
  const trigger = getSeasonalSourceTrigger(event);
  if (trigger && state.car) showSeasonalSourceTooltip(state.car, trigger, true);
}

function handleSeasonalSourceFocusOut(event) {
  const trigger = getSeasonalSourceTrigger(event);
  if (trigger) hideSeasonalSourceTooltip(trigger);
}

function showSeasonalSourceTooltip(car, trigger, keyboard = false) {
  els.seasonalSourceTooltip.innerHTML = `
    <strong>${escapeHtml(`${displayYear(car.year)} ${getDefaultCarName(car)}`)}</strong>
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
  els.seasonalSourceTooltip.classList.remove("is-visible", "is-keyboard");
  els.seasonalSourceTooltip.setAttribute("aria-hidden", "true");
  els.seasonalSourceTooltip.hidden = true;
  state.seasonalSourceTrigger = null;
}

function updateIntroCount() {
  if (!els.introCount || !els.introInput) return;
  els.introCount.textContent = `${els.introInput.value.trim().length} 字`;
}

function renderSetupEditor(setups, owned) {
  if (!els.setupList || !els.addSetupBtn) return;
  const normalized = normalizeCarSetups(setups, owned);
  els.addSetupBtn.textContent = owned ? "添加车辆" : "添加并收藏";

  if (!normalized.length) {
    els.setupList.innerHTML = `
      <div class="detail-setup-empty">
        尚未收藏这辆车。点击“添加并收藏”即可建立第一辆车的调教标签。
      </div>
    `;
    return;
  }

  els.setupList.innerHTML = normalized.map((setup, index) => {
    const canRemove = normalized.length > 1 || !owned;
    return `
      <div class="detail-setup-row" data-setup-id="${escapeHtml(setup.id)}">
        <span class="detail-setup-index" aria-hidden="true">${index + 1}</span>
        <label class="detail-text-field detail-setup-field">
          <span class="sr-only">第 ${index + 1} 辆车的调教标签</span>
          <input
            type="text"
            maxlength="60"
            value="${escapeHtml(setup.label)}"
            data-setup-label
            aria-label="第 ${index + 1} 辆车的调教标签"
          >
        </label>
        <button
          class="ui-button detail-setup-remove"
          type="button"
          data-remove-setup
          ${canRemove ? "" : "disabled"}
          aria-label="移除${escapeHtml(setup.label)}"
        >移除</button>
      </div>
    `;
  }).join("");
}

function addSetup() {
  if (!state.car) return;
  const current = state.collection.cars[state.car.id] || {};
  const setups = normalizeCarSetups(current.setups, current.owned === true);
  const modifiedAt = new Date().toISOString();
  const setup = {
    id: createSetupId(),
    label: getDefaultSetupLabel(setups.length),
    createdAt: modifiedAt,
    modifiedAt
  };
  saveSetupChanges([...setups, setup], true, "已添加一辆车，可继续编辑调教标签。");

  requestAnimationFrame(() => {
    const input = [...els.setupList.querySelectorAll("[data-setup-label]")].at(-1);
    input?.focus();
    input?.select();
  });
}

function handleSetupLabelInput(event) {
  const input = event.target.closest("[data-setup-label]");
  if (!input || !state.car) return;
  state.setupLabelsDirty = true;
  els.saveSetupBtn.classList.add("is-dirty");
  setStatus("调教标签已修改，请点击“保存标签”。", "warn");
}

function saveSetupLabels() {
  if (!state.car) return;
  const current = state.collection.cars[state.car.id] || {};
  saveSetupChanges(readSetupInputs(), current.owned === true, "调教标签已保存。");
}

function handleSetupListClick(event) {
  const button = event.target.closest("[data-remove-setup]");
  if (!button || button.disabled || !state.car) return;
  const row = button.closest("[data-setup-id]");
  const setupId = row?.dataset.setupId;
  const current = state.collection.cars[state.car.id] || {};
  const setups = normalizeCarSetups(current.setups, current.owned === true);
  if (current.owned === true && setups.length <= 1) {
    setStatus("已收藏车辆至少需要保留一个调教标签。", "warn");
    return;
  }
  const nextSetups = setups.filter(setup => setup.id !== setupId);
  saveSetupChanges(nextSetups, current.owned === true && nextSetups.length > 0, "已移除这辆车的调教记录。");
}

function readSetupInputs() {
  if (!els.setupList) return [];
  return [...els.setupList.querySelectorAll("[data-setup-id]")].map((row, index) => {
    const current = state.collection.cars[state.car.id]?.setups?.find(setup => setup.id === row.dataset.setupId) || {};
    const modifiedAt = new Date().toISOString();
    return {
      id: row.dataset.setupId || createSetupId(),
      label: cleanCsvText(row.querySelector("[data-setup-label]")?.value) || getDefaultSetupLabel(index),
      createdAt: current.createdAt || modifiedAt,
      modifiedAt
    };
  });
}

function saveSetupChanges(setups, owned, message) {
  if (!state.car) return;
  const current = state.collection.cars[state.car.id] || {};
  const modifiedAt = new Date().toISOString();
  const normalized = normalizeCarSetups(setups, owned).map(setup => ({
    ...setup,
    createdAt: setup.createdAt || modifiedAt,
    modifiedAt
  }));
  const hasOtherDetails = Boolean(current.intro);

  if (owned || normalized.length || hasOtherDetails) {
    state.collection.cars[state.car.id] = {
      ...current,
      owned,
      setups: normalized,
      deleted: false,
      modifiedAt
    };
    if (owned) {
      state.collection.cars[state.car.id].ownedAt = current.ownedAt || modifiedAt;
    }
  } else {
    state.collection.cars[state.car.id] = { owned: false, deleted: true, modifiedAt };
  }

  state.collection.updatedAt = modifiedAt;
  state.setupLabelsDirty = false;
  saveCollectionToLocalStorage();
  renderDetail(els.detailImage.currentSrc || els.detailImage.src);
  setStatus(state.cloudAvailable ? `${message} 正在同步其他设备。` : message, "ok");
  notifyParentCollectionSaved();
}

function createSetupId() {
  if (globalThis.crypto?.randomUUID) return `setup-${globalThis.crypto.randomUUID()}`;
  return `setup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function getDefaultSetupLabel(index) {
  const chineseNumbers = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  return `车辆${chineseNumbers[index] || index + 1}`;
}

function saveIntro() {
  if (!state.car) return;
  const current = state.collection.cars[state.car.id] || {};
  const intro = els.introInput.value.trim();
  const setups = normalizeCarSetups(readSetupInputs(), current.owned === true);
  const modifiedAt = new Date().toISOString();
  if (intro || current.owned || setups.length) {
    state.collection.cars[state.car.id] = { ...current, intro, setups, deleted: false, modifiedAt };
    if (!state.collection.cars[state.car.id].owned) delete state.collection.cars[state.car.id].owned;
    if (!intro) delete state.collection.cars[state.car.id].intro;
  } else {
    state.collection.cars[state.car.id] = { owned: false, deleted: true, modifiedAt };
  }
  state.collection.updatedAt = modifiedAt;
  saveCollectionToLocalStorage();
  renderDetail(els.detailImage.src);
  setStatus(state.cloudAvailable ? "车辆详情已保存，正在同步其他设备。" : "车辆详情已保存。", "ok");
  notifyParentCollectionSaved();
  clearTimeout(state.saveFeedbackTimer);
  els.saveIntroBtn.textContent = "已保存";
  els.saveIntroBtn.classList.add("is-saved");
  state.saveFeedbackTimer = setTimeout(() => {
    els.saveIntroBtn.textContent = "保存详情";
    els.saveIntroBtn.classList.remove("is-saved");
  }, 1200);
}

function toggleDetailOwned() {
  if (!state.car) return;
  const current = state.collection.cars[state.car.id] || {};
  const owned = els.detailOwnedInput.checked;
  const modifiedAt = new Date().toISOString();
  if (owned) {
    const setups = normalizeCarSetups(current.setups, true);
    state.collection.cars[state.car.id] = {
      ...current,
      owned: true,
      setups,
      deleted: false,
      ownedAt: current.ownedAt || modifiedAt,
      modifiedAt
    };
  } else {
    const setups = normalizeCarSetups(current.setups, false);
    state.collection.cars[state.car.id] = current.intro || setups.length
      ? { ...current, owned: false, setups, deleted: false, modifiedAt }
      : { owned: false, deleted: true, modifiedAt };
  }
  state.collection.updatedAt = modifiedAt;
  saveCollectionToLocalStorage();
  renderDetail(els.detailImage.currentSrc || els.detailImage.src);
  setStatus(state.cloudAvailable ? "收藏状态已保存，正在同步其他设备。" : "收藏状态已保存。", "ok");
  notifyParentCollectionSaved();
}

function notifyParentCollectionSaved() {
  if (state.embedded && window.parent !== window) {
    window.parent.postMessage({
      type: "fh6:collection-saved",
      carId: state.car.id,
      collection: state.collection
    }, window.location.origin);
  }
}

async function loadCars() {
  const response = await fetch(`${CAR_DATABASE_FILE}?v=${ASSET_VERSION}`, { cache: "force-cache" });
  if (!response.ok) throw new Error("无法读取车辆数据库。");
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

function formatMakeDisplay(make) {
  const english = cleanCsvText(make) || "-";
  return typeof window.fh6FormatMakeName === "function"
    ? window.fh6FormatMakeName(english, window.fh6InterfaceSettings?.nameLanguage)
    : english;
}

function getCarImageUrl(car, imageMap) {
  return imageMap.get(car.referenceId) || imageMap.get(car.id);
}

async function loadImageIndex() {
  const map = new Map();
  try {
    const response = await fetch(`./images/cars/manifest.json?v=${ASSET_VERSION}`, { cache: "force-cache" });
    if (!response.ok) return map;
    const files = await response.json();
    (Array.isArray(files) ? files : files.images || []).forEach(fileName => {
      const cleanName = String(fileName || "").split("/").pop();
      const dotIndex = cleanName.lastIndexOf(".");
      if (dotIndex > 0) map.set(cleanName.slice(0, dotIndex), `./images/cars/${encodeURIComponent(cleanName)}`);
    });
  } catch {
    return map;
  }
  return map;
}

async function loadCollection() {
  const local = loadCollectionFromLocalStorage();
  let deviceCollection = local;
  if (!deviceCollection) {
    try {
      const response = await fetch(`${COLLECTION_FILE}?v=${ASSET_VERSION}`, { cache: "force-cache" });
      deviceCollection = response.ok ? normalizeCollection(JSON.parse(await response.text())) : createEmptyCollection();
    } catch {
      deviceCollection = createEmptyCollection();
    }
  }
  if (!window.fh6CollectionSync) return deviceCollection;

  const remoteCollection = await window.fh6CollectionSync.loadRemote();
  if (!remoteCollection) return deviceCollection;
  state.cloudAvailable = true;
  const remote = normalizeCollection(remoteCollection);
  const merged = normalizeCollection(window.fh6CollectionSync.mergeCollections(deviceCollection, remote));
  if (JSON.stringify(merged) !== JSON.stringify(remote)) {
    window.fh6CollectionSync.queueSave(merged, 0);
  }
  return merged;
}

function loadCollectionFromLocalStorage() {
  try {
    const text = window.localStorage.getItem(LOCAL_COLLECTION_KEY);
    return text ? normalizeCollection(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

function saveCollectionToLocalStorage() {
  const value = createCollectionValue();
  try {
    window.localStorage.setItem(LOCAL_COLLECTION_KEY, `${JSON.stringify(value, null, 2)}\n`);
  } catch {
    setStatus("当前设备的浏览器保存失败，正在尝试共享同步。", "warn");
  }
  window.fh6CollectionSync?.queueSave(value);
}

function createCollectionJson() {
  return `${JSON.stringify(createCollectionValue(), null, 2)}\n`;
}

function createCollectionValue() {
  const cars = {};
  for (const [id, current] of Object.entries(state.collection.cars)) {
    const intro = cleanCsvText(current.intro);
    const setups = normalizeCarSetups(current.setups, current.owned === true);
    if (current.owned === true || intro || setups.length || current.deleted === true) {
      cars[id] = {};
      if (current.owned === true) cars[id].owned = true;
      if (intro) cars[id].intro = intro;
      if (setups.length) cars[id].setups = setups;
      if (current.deleted === true) cars[id].deleted = true;
      if (current.ownedAt) cars[id].ownedAt = current.ownedAt;
      if (current.modifiedAt) cars[id].modifiedAt = current.modifiedAt;
    }
  }
  return { version: COLLECTION_SCHEMA_VERSION, updatedAt: state.collection.updatedAt || new Date().toISOString(), cars };
}

function createEmptyCollection() {
  return { version: COLLECTION_SCHEMA_VERSION, updatedAt: null, cars: {} };
}

function normalizeCollection(value) {
  const collection = createEmptyCollection();
  if (!value || typeof value !== "object") return collection;
  collection.version = Math.max(COLLECTION_SCHEMA_VERSION, Number(value.version) || 1);
  collection.updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : null;
  if (value.cars && typeof value.cars === "object") {
    for (const [id, car] of Object.entries(value.cars)) {
      if (car === true) collection.cars[id] = { owned: true, setups: normalizeCarSetups([], true) };
      else if (car && typeof car === "object") {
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
  const usedIds = new Set();
  const setups = source.map((item, index) => {
    const setup = typeof item === "string" ? { label: item } : (item && typeof item === "object" ? item : {});
    let id = cleanCsvText(setup.id) || `setup-${index + 1}`;
    while (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);
    return {
      id,
      label: cleanCsvText(setup.label) || getDefaultSetupLabel(index),
      createdAt: typeof setup.createdAt === "string" ? setup.createdAt : "",
      modifiedAt: typeof setup.modifiedAt === "string" ? setup.modifiedAt : ""
    };
  });

  if (owned && !setups.length) {
    setups.push({
      id: "setup-default",
      label: getDefaultSetupLabel(0),
      createdAt: "",
      modifiedAt: ""
    });
  }
  return setups;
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

function translateCarType(type) {
  return CAR_TYPE_TRANSLATIONS[type] || type || "-";
}

function translateRarity(rarity) {
  return RARITY_TRANSLATIONS[rarity] || rarity || RARITY_TRANSLATIONS.UNKNOWN;
}

function translateDrivetrain(drivetrain) {
  return DRIVETRAIN_TRANSLATIONS[drivetrain] || drivetrain || "未知驱动方式";
}

function cleanCsvText(value) {
  return String(value ?? "").trim();
}

function displayYear(value) {
  return value === null ? "-" : String(value);
}

function formatEmpty(value) {
  return value === null || value === undefined || value === "" ? "-" : String(value);
}

function formatPrice(value) {
  return value === null ? "-" : `${new Intl.NumberFormat("en-US").format(value)} CR`;
}

function getPriceLabel(car) {
  return canBuyInAutoshow(car) ? "车展价格" : "价值";
}

function renderValueLabel() {
  return `<span class="value-label">价值<span class="value-info" tabindex="0" aria-label="不可在车展购买">!</span><span class="value-tooltip" role="tooltip">不可在车展购买</span></span>`;
}

function getDefaultCarName(car) {
  const vehicle = cleanCsvText(car?.vehicle);
  const make = cleanCsvText(car?.make);
  if (!make) return vehicle;
  const prefix = new RegExp(`^${escapeRegExp(make)}(?:\\s+|$)`, "i");
  return vehicle.replace(prefix, "").trim() || vehicle;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatVehiclePrice(car) {
  return formatPrice(car.price);
}

function canBuyInAutoshow(car) {
  return (car.sourceItems || []).some(item => item.value === "Autoshow" || item.value === "Autoshow DLC");
}

function setStatus(message, tone = "warn") {
  els.statusStrip.hidden = tone === "ok" || !message;
  els.statusText.textContent = message;
  els.statusStrip.classList.toggle("is-ok", tone === "ok");
  els.statusStrip.classList.toggle("is-error", tone === "error");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

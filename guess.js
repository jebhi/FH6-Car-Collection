const CAR_DATABASE_FILE = "./data/cars.json";
const IMAGE_MANIFEST_FILE = "./images/cars/manifest.json";
const PLACEHOLDER_IMAGE = "./images/placeholder-car.svg";
const HIDDEN_CARS_STORAGE_KEY = "fh6carlist.guess.hiddenCars";
const DUPLICATE_EDITION_PATTERN = /\s+(?:Forza Edition|Welcome Pack|Fanta Edition)$/i;

const state = {
  cars: [],
  quizCars: [],
  eligibleCars: [],
  hiddenCarIds: new Set(),
  current: null,
  options: [],
  answered: false,
  previewedAnswerId: null,
  rounds: 0,
  correct: 0,
  streak: 0,
  preparedQuestion: null,
  questionToken: 0
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  bindEvents();

  try {
    const [cars, imageMap] = await Promise.all([
      loadCars(),
      loadImageManifest()
    ]);
    state.cars = cars;
    const carsWithImages = cars
      .map(car => ({ ...car, image: imageMap.get(car.id) || imageMap.get(car.catalogId) }))
      .filter(car => car.image);
    state.quizCars = removeDuplicateEditions(carsWithImages);
    state.hiddenCarIds = loadHiddenCarIds();
    refreshEligibleCars();

    if (state.eligibleCars.length < 4) {
      throw new Error("可用图片少于 4 张，无法生成题目。");
    }

    updateHiddenControls();
    setStatus(`题库已加载 ${state.eligibleCars.length} 辆车。`, "ok");
    await nextQuestion();
  } catch (error) {
    console.error(error);
    setStatus(error.message || "题库加载失败。", "error");
  }
}

function cacheElements() {
  els.statusStrip = document.querySelector(".status-strip");
  els.statusText = document.getElementById("statusText");
  els.roundCount = document.getElementById("roundCount");
  els.correctCount = document.getElementById("correctCount");
  els.streakCount = document.getElementById("streakCount");
  els.accuracyRate = document.getElementById("accuracyRate");
  els.guessImage = document.getElementById("guessImage");
  els.optionsGrid = document.getElementById("optionsGrid");
  els.nextBtn = document.getElementById("nextBtn");
  els.hideCarBtn = document.getElementById("hideCarBtn");
  els.hideCarDialog = document.getElementById("hideCarDialog");
  els.hideCarCancelBtn = document.getElementById("hideCarCancelBtn");
  els.hideCarConfirmBtn = document.getElementById("hideCarConfirmBtn");
  els.restoreHiddenBtn = document.getElementById("restoreHiddenBtn");
  els.restartBtn = document.getElementById("restartBtn");
}

function bindEvents() {
  els.optionsGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-answer-id]");
    if (!button) return;
    if (state.answered) {
      previewAnsweredOption(button.dataset.answerId);
      return;
    }
    chooseAnswer(button.dataset.answerId);
  });

  els.nextBtn.addEventListener("click", nextQuestion);
  els.hideCarBtn.addEventListener("click", openHideCarDialog);
  els.hideCarCancelBtn.addEventListener("click", closeHideCarDialog);
  els.hideCarConfirmBtn.addEventListener("click", () => {
    closeHideCarDialog();
    hideCurrentCar();
  });
  els.hideCarDialog.addEventListener("click", event => {
    if (event.target === els.hideCarDialog) closeHideCarDialog();
  });
  els.restoreHiddenBtn.addEventListener("click", restoreHiddenCars);
  els.restartBtn.addEventListener("click", restartGame);
}

async function loadCars() {
  const response = await fetch(`${CAR_DATABASE_FILE}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("无法读取车辆数据库。");
  const database = await response.json();
  if (!Array.isArray(database?.cars) || database.cars.length < 4) {
    throw new Error("车辆数据库可用车辆少于 4 辆。");
  }
  return database.cars;
}

async function loadImageManifest() {
  const response = await fetch(`${IMAGE_MANIFEST_FILE}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("无法读取图片清单。");

  const files = await response.json();
  const map = new Map();
  for (const fileName of files) {
    const cleanName = String(fileName || "").split("/").pop();
    const dotIndex = cleanName.lastIndexOf(".");
    if (dotIndex <= 0) continue;
    const id = cleanName.slice(0, dotIndex);
    map.set(id, `./images/cars/${encodeURIComponent(cleanName)}`);
  }
  return map;
}


async function nextQuestion() {
  const token = ++state.questionToken;
  els.nextBtn.disabled = true;
  clearGuessImage();
  setStatus("正在准备下一辆车...", "ok");
  const question = state.preparedQuestion ? await state.preparedQuestion : await prepareQuestion();
  if (token !== state.questionToken) return;

  state.current = question.current;
  state.options = question.options;
  state.answered = false;
  state.previewedAnswerId = null;

  els.nextBtn.disabled = true;
  els.hideCarBtn.disabled = state.eligibleCars.length <= 4;
  renderOptions();
  renderStats();
  await showGuessImage(state.current, "待猜车辆", token);
  if (token !== state.questionToken) return;
  animateQuestionRefresh(els.optionsGrid);
  setStatus("选择这辆车的正确名称。", "ok");
  state.preparedQuestion = prepareQuestion();
}

function clearGuessImage() {
  els.guessImage.getAnimations?.().forEach(animation => animation.cancel());
  els.guessImage.style.opacity = "0";
  els.guessImage.src = PLACEHOLDER_IMAGE;
  els.guessImage.alt = "正在准备下一题";
}

async function showGuessImage(car, alt, token = state.questionToken) {
  if (!car) return;
  const src = car.image || PLACEHOLDER_IMAGE;
  const resolvedSrc = new URL(src, document.baseURI).href;
  const sourceChanged = els.guessImage.src !== resolvedSrc;

  els.guessImage.getAnimations?.().forEach(animation => animation.cancel());
  if (sourceChanged) {
    els.guessImage.style.opacity = "0";
    els.guessImage.src = src;
    try {
      await els.guessImage.decode?.();
    } catch {
      // The image element's error handling will keep the question usable.
    }
  }

  if (token !== state.questionToken) return;
  els.guessImage.alt = alt;
  els.guessImage.style.opacity = "";
  animateQuestionRefresh(els.guessImage);
}

async function prepareQuestion() {
  const pool = state.current
    ? state.eligibleCars.filter(car => car.id !== state.current.id)
    : state.eligibleCars;
  const current = randomItem(pool.length ? pool : state.eligibleCars);
  const wrongOptions = getWrongOptions(current);
  const options = shuffle([current, ...wrongOptions]);
  await Promise.all(options.map(car => preloadImage(car.image || PLACEHOLDER_IMAGE)));
  return { current, options };
}

function preloadImage(src) {
  return new Promise(resolve => {
    const image = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    image.addEventListener("load", finish, { once: true });
    image.addEventListener("error", finish, { once: true });
    image.src = src;
    if (image.complete) finish();
    image.decode?.().then(finish).catch(() => null);
    setTimeout(finish, 5000);
  });
}

function animateQuestionRefresh(element) {
  if (!element?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  element.animate([
    { opacity: 0.72, transform: "scale(0.99)" },
    { opacity: 1, transform: "scale(1)" }
  ], {
    duration: 180,
    easing: "cubic-bezier(0.23, 1, 0.32, 1)"
  });
}

function getWrongOptions(current) {
  const selectedIds = new Set([current.id]);
  const selectedFamilies = new Set([getVariantFamilyKey(current)]);
  const sameMake = shuffle(state.eligibleCars.filter(car => (
    car.id !== current.id &&
    car.make &&
    car.make === current.make
  )));
  const fallback = shuffle(state.eligibleCars.filter(car => car.id !== current.id && car.make !== current.make));
  const options = [];

  for (const car of [...sameMake, ...fallback]) {
    const familyKey = getVariantFamilyKey(car);
    if (selectedIds.has(car.id) || selectedFamilies.has(familyKey)) continue;
    selectedIds.add(car.id);
    selectedFamilies.add(familyKey);
    options.push(car);
    if (options.length === 3) break;
  }

  return options;
}

function chooseAnswer(answerId) {
  if (state.answered) return;
  state.answered = true;
  state.rounds += 1;

  const isCorrect = answerId === state.current.id;
  state.previewedAnswerId = answerId;
  const selectedCar = state.options.find(car => car.id === answerId);
  if (selectedCar) showSelectedAnswerImage(selectedCar);
  if (isCorrect) {
    state.correct += 1;
    state.streak += 1;
    setStatus("答对了。", "ok");
  } else {
    state.streak = 0;
    setStatus(`答错了。正确答案是 ${formatCarName(state.current)}。`, "error");
  }

  renderOptions(answerId);
  renderStats();
  els.nextBtn.disabled = false;
}

function showSelectedAnswerImage(car) {
  const token = state.questionToken;
  const src = car.image || PLACEHOLDER_IMAGE;
  els.guessImage.getAnimations?.().forEach(animation => animation.cancel());
  els.guessImage.style.opacity = "0";
  els.guessImage.src = src;
  els.guessImage.alt = formatCarName(car);
  const decoding = els.guessImage.decode?.();
  Promise.resolve(decoding).catch(() => null).then(() => {
    if (token !== state.questionToken || els.guessImage.src !== new URL(src, document.baseURI).href) return;
    els.guessImage.style.opacity = "1";
    animateQuestionRefresh(els.guessImage);
  });
}

function previewAnsweredOption(answerId) {
  const selectedCar = state.options.find(car => car.id === answerId);
  if (!selectedCar) return;
  state.previewedAnswerId = answerId;
  showSelectedAnswerImage(selectedCar);
  els.optionsGrid.querySelectorAll("[data-answer-id]").forEach(button => {
    const previewed = button.dataset.answerId === answerId;
    button.classList.toggle("is-previewed", previewed);
    button.setAttribute("aria-pressed", String(previewed));
  });
}

function renderOptions(selectedId = null) {
  els.optionsGrid.innerHTML = state.options.map(car => {
    const classes = ["answer-button"];
    if (state.answered && car.id === state.current.id) classes.push("is-correct");
    if (state.answered && car.id === selectedId && car.id !== state.current.id) classes.push("is-wrong");
    if (state.answered && car.id === state.previewedAnswerId) classes.push("is-previewed");

    return `
      <button class="${classes.join(" ")}" type="button" data-answer-id="${escapeHtml(car.id)}" aria-pressed="${state.answered && car.id === state.previewedAnswerId}">
        ${escapeHtml(formatCarName(car))}
      </button>
    `;
  }).join("");
}

function renderStats() {
  els.roundCount.textContent = formatNumber(state.rounds);
  els.correctCount.textContent = formatNumber(state.correct);
  els.streakCount.textContent = formatNumber(state.streak);
  els.accuracyRate.textContent = `${state.rounds ? Math.round((state.correct / state.rounds) * 100) : 0}%`;
}

function restartGame() {
  state.current = null;
  state.options = [];
  state.answered = false;
  state.previewedAnswerId = null;
  state.rounds = 0;
  state.correct = 0;
  state.streak = 0;
  state.preparedQuestion = null;
  nextQuestion();
}

function removeDuplicateEditions(cars) {
  const standardFamilies = new Set(cars
    .filter(car => !DUPLICATE_EDITION_PATTERN.test(car.vehicle))
    .map(getVariantFamilyKey));

  return cars.filter(car => (
    !DUPLICATE_EDITION_PATTERN.test(car.vehicle) ||
    !standardFamilies.has(getVariantFamilyKey(car))
  ));
}

function getVariantFamilyKey(car) {
  const model = String(car?.vehicle || "")
    .replace(DUPLICATE_EDITION_PATTERN, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${String(car?.make || "").toLowerCase()}|${model}`;
}

function loadHiddenCarIds() {
  try {
    const value = JSON.parse(window.localStorage.getItem(HIDDEN_CARS_STORAGE_KEY) || "[]");
    return new Set(Array.isArray(value) ? value.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function saveHiddenCarIds() {
  try {
    window.localStorage.setItem(HIDDEN_CARS_STORAGE_KEY, JSON.stringify([...state.hiddenCarIds]));
  } catch {
    setStatus("浏览器无法保存隐藏车辆设置。", "error");
  }
}

function refreshEligibleCars() {
  state.eligibleCars = state.quizCars.filter(car => !state.hiddenCarIds.has(car.id));
}

function hideCurrentCar() {
  if (!state.current) return;
  if (state.eligibleCars.length <= 4) {
    setStatus("题库至少需要保留 4 辆车，不能继续隐藏。", "error");
    return;
  }
  state.hiddenCarIds.add(state.current.id);
  saveHiddenCarIds();
  refreshEligibleCars();
  updateHiddenControls();
  state.current = null;
  state.options = [];
  state.answered = false;
  state.previewedAnswerId = null;
  state.preparedQuestion = null;
  nextQuestion();
}

function openHideCarDialog() {
  if (!state.current || els.hideCarBtn.disabled) return;
  if (typeof els.hideCarDialog.showModal === "function") els.hideCarDialog.showModal();
  else els.hideCarDialog.setAttribute("open", "");
}

function closeHideCarDialog() {
  if (typeof els.hideCarDialog.close === "function" && els.hideCarDialog.open) {
    els.hideCarDialog.close();
    return;
  }
  els.hideCarDialog.removeAttribute("open");
}

function restoreHiddenCars() {
  state.hiddenCarIds.clear();
  saveHiddenCarIds();
  refreshEligibleCars();
  updateHiddenControls();
  state.preparedQuestion = null;
  setStatus("已恢复所有隐藏车辆，它们会从后续题目重新出现。", "ok");
}

function updateHiddenControls() {
  const hiddenCount = state.hiddenCarIds.size;
  els.restoreHiddenBtn.hidden = hiddenCount === 0;
  els.restoreHiddenBtn.textContent = `恢复隐藏车辆（${hiddenCount}）`;
}

function formatCarName(car) {
  if (!car) return "未知车辆";
  return `${displayYear(car.year)} ${car.vehicle}`;
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function displayYear(value) {
  return value === null ? "-" : String(value);
}

function formatNumber(value) {
  return new Intl.NumberFormat("zh-CN").format(value);
}

function setStatus(message, tone = "warn") {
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

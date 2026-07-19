const CAR_DATABASE_FILE = "./data/cars.json";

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
  makers: [],
  countries: [],
  current: null,
  options: [],
  answered: false,
  rounds: 0,
  correct: 0,
  streak: 0,
  speechEnabled: false
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  bindEvents();
  warmUpSpeech();

  try {
    state.makers = await loadMakers();
    state.countries = [...new Set(state.makers.map(item => item.country).filter(Boolean))];
    if (state.makers.length < 4 || state.countries.length < 4) {
      throw new Error("车厂知识题库不足 4 个选项。");
    }

    setStatus(`题库已加载 ${state.makers.length} 个车厂。`, "ok");
    nextQuestion();
  } catch (error) {
    console.error(error);
    setStatus(error.message || "题库加载失败。", "error");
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
  els.roundCount = document.getElementById("roundCount");
  els.correctCount = document.getElementById("correctCount");
  els.streakCount = document.getElementById("streakCount");
  els.accuracyRate = document.getElementById("accuracyRate");
  els.questionType = document.getElementById("questionType");
  els.questionTitle = document.getElementById("questionTitle");
  els.questionHint = document.getElementById("questionHint");
  els.questionCard = document.querySelector(".make-question-card");
  els.replaySpeakBtn = document.getElementById("replaySpeakBtn");
  els.optionsGrid = document.getElementById("optionsGrid");
  els.startSpeakBtn = document.getElementById("startSpeakBtn");
  els.nextBtn = document.getElementById("nextBtn");
  els.restartBtn = document.getElementById("restartBtn");
}

function bindEvents() {
  els.optionsGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-answer-id]");
    if (!button || state.answered) return;
    chooseAnswer(button.dataset.answerId);
  });

  els.startSpeakBtn.addEventListener("click", () => {
    state.speechEnabled = true;
    els.startSpeakBtn.textContent = "读题已开启";
    speakCurrentMake(els.startSpeakBtn);
  });
  els.replaySpeakBtn.addEventListener("click", () => {
    state.speechEnabled = true;
    els.startSpeakBtn.textContent = "读题已开启";
    speakCurrentMake(els.replaySpeakBtn);
  });
  els.nextBtn.addEventListener("click", () => nextQuestion({ autoSpeak: state.speechEnabled }));
  els.restartBtn.addEventListener("click", restartGame);
  window.addEventListener("fh6:settings-change", () => {
    state.makers.forEach(item => { item.displayName = translateMake(item.make); });
    if (state.current) {
      state.current.displayName = translateMake(state.current.make);
      renderQuestion();
    }
  });
}

async function loadMakers() {
  const response = await fetch(`${CAR_DATABASE_FILE}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("无法读取车辆数据库。");

  const database = await response.json();
  if (!Array.isArray(database?.cars)) throw new Error("车辆数据库格式无效。");
  const grouped = new Map();
  database.cars.forEach(item => {
    if (!item.make || !item.country) return;
    if (!grouped.has(item.make)) {
      grouped.set(item.make, {
        make: item.make,
        displayName: translateMake(item.make),
        country: item.country
      });
    }
  });

  return [...grouped.values()].sort((a, b) => a.make.localeCompare(b.make, "en"));
}

function nextQuestion(options = {}) {
  state.current = randomItem(state.makers);
  state.options = createOptions(state.current);
  state.answered = false;
  els.nextBtn.disabled = true;

  renderQuestion();
  renderOptions();
  renderStats();
  animateQuestionRefresh(els.questionCard);
  animateQuestionRefresh(els.optionsGrid);
  setStatus("选择这个车厂来自哪个国家。可点开始并读题。", "ok");
  if (options.autoSpeak) speakCurrentMake();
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

function createOptions(current) {
  const wrongCountries = shuffle(state.countries.filter(country => country !== current.country)).slice(0, 3);
  return shuffle([current.country, ...wrongCountries]).map(country => ({
    id: country,
    label: translateCountry(country)
  }));
}

function renderQuestion() {
  els.questionType.textContent = "车厂国家";
  els.questionTitle.textContent = state.current.displayName;
  els.questionHint.textContent = "选择正确的国家或地区";
}

async function speakCurrentMake(activeElement = null) {
  if (!state.current) return;
  if (!window.fh6Speech?.isSupported()) {
    setStatus("当前浏览器不支持读音。", "error");
    return;
  }

  const text = state.current.make;

  try {
    setStatus("正在读出车厂名...", "ok");
    await window.fh6Speech.speak(text, {
      lang: "en-US",
      rate: 0.9,
      activeElement
    });
    setStatus("选择这个车厂来自哪个国家。", "ok");
  } catch (error) {
    console.warn("speech failed:", error);
    setStatus("浏览器朗读不可用，请检查系统声音或浏览器权限。", "error");
  }
}

function chooseAnswer(answerId) {
  state.answered = true;
  state.rounds += 1;

  const correctId = getCorrectAnswerId();
  const isCorrect = answerId === correctId;
  if (isCorrect) {
    state.correct += 1;
    state.streak += 1;
    setStatus("答对了。", "ok");
  } else {
    state.streak = 0;
    setStatus(`答错了，正确答案是 ${getCorrectAnswerLabel()}。`, "error");
  }

  renderOptions(answerId);
  renderStats();
  els.nextBtn.disabled = false;
}

function renderOptions(selectedId = null) {
  const correctId = getCorrectAnswerId();
  els.optionsGrid.innerHTML = state.options.map(option => {
    const classes = ["answer-button"];
    if (state.answered && option.id === correctId) classes.push("is-correct");
    if (state.answered && option.id === selectedId && option.id !== correctId) classes.push("is-wrong");

    return `
      <button class="${classes.join(" ")}" type="button" data-answer-id="${escapeHtml(option.id)}"${state.answered ? " disabled" : ""}>
        ${escapeHtml(option.label)}
      </button>
    `;
  }).join("");
}

function getCorrectAnswerId() {
  return state.current.country;
}

function getCorrectAnswerLabel() {
  return translateCountry(state.current.country);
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
  state.rounds = 0;
  state.correct = 0;
  state.streak = 0;
  nextQuestion({ autoSpeak: state.speechEnabled });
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

function translateMake(make) {
  return typeof window.fh6FormatMakeName === "function"
    ? window.fh6FormatMakeName(make, window.fh6InterfaceSettings?.nameLanguage)
    : (make || "-");
}

function translateCountry(country) {
  return COUNTRY_TRANSLATIONS[country] || country || "-";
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

(function initSiteUtilities() {
  const SETTINGS_KEY = "fh6carlist.interface-settings";
  const OFFICIAL_LOCALIZED_MAKE_NAMES = Object.freeze({
    "Acura": "讴歌",
    "Alfa Romeo": "阿尔法·罗密欧",
    "Aston Martin": "阿斯顿马丁",
    "Audi": "奥迪",
    "Bentley": "宾利",
    "BMW": "宝马",
    "Buick": "别克",
    "Cadillac": "凯迪拉克",
    "Chevrolet": "雪佛兰",
    "Datsun": "达特桑",
    "Dodge": "道奇",
    "Ferrari": "法拉利",
    "Ford": "福特",
    "Formula Drift": "漂移方程式",
    "Honda": "本田",
    "Hyundai": "现代",
    "Jaguar": "捷豹",
    "Koenigsegg": "科尼赛格",
    "Lamborghini": "兰博基尼",
    "Lancia": "蓝旗亚",
    "Land Rover": "路虎",
    "Lexus": "雷克萨斯",
    "Lincoln": "林肯",
    "Lotus": "莲花",
    "Maserati": "玛莎拉蒂",
    "Mazda": "马自达",
    "McLaren": "迈凯伦",
    "Mercedes-AMG": "梅赛德斯-AMG",
    "Mercedes-Benz": "梅赛德斯-奔驰",
    "Mitsubishi": "三菱",
    "Nissan": "日产",
    "Opel": "欧宝",
    "Pagani": "帕加尼",
    "Peugeot": "标致",
    "Polaris": "北极星",
    "Pontiac": "庞蒂亚克",
    "Porsche": "保时捷",
    "Renault": "雷诺",
    "Saleen": "赛麟",
    "Subaru": "斯巴鲁",
    "Toyota": "丰田",
    "Volkswagen": "大众",
    "Volvo": "沃尔沃",
    "Wuling": "五菱"
  });
  const OFFICIAL_ENGLISH_MAKE_NAMES = Object.freeze({
    "Rivian": "RIVIAN"
  });
  const embedded = new URLSearchParams(window.location.search).get("embedded") === "1";
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rawPage = window.location.pathname.split("/").filter(Boolean).pop() || "index.html";
  const page = rawPage.includes(".") ? rawPage : `${rawPage}.html`;
  const settings = loadSettings();

  window.fh6FormatMakeName = (make, language = settings.nameLanguage) => {
    const english = String(make || "").trim();
    if (!english) return "-";
    const officialEnglish = OFFICIAL_ENGLISH_MAKE_NAMES[english] || english;
    if (language === "english") return officialEnglish;
    return OFFICIAL_LOCALIZED_MAKE_NAMES[english] || officialEnglish;
  };

  applySettings(settings);
  startPendingPageEntry();
  setupBackToTop();
  setupEmbeddedPage();
  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || event.data?.type !== "fh6:tab-activated" || !event.data.settings) return;
    Object.assign(settings, event.data.settings);
    applySettings(settings);
  });
  if (!embedded) {
    injectBottomNavigation();
    injectSettings();
    document.body.classList.add("has-global-navigation");
  }

  function setupBackToTop() {
    const button = document.getElementById("backToTopBtn");
    if (!button) return;
    const update = () => button.classList.toggle("is-visible", window.scrollY > 520);
    window.addEventListener("scroll", update, { passive: true });
    button.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: motionQuery.matches ? "auto" : "smooth" });
    });
    update();
  }

  function setupEmbeddedPage() {
    if (!embedded) return;
    document.body.classList.add("is-embedded-tab");
    document.addEventListener("click", event => {
      const link = event.target.closest("a[href]");
      if (!link || link.target || link.hasAttribute("download")) return;
      const target = new URL(link.href, window.location.href);
      if (target.origin !== window.location.origin) return;
      target.searchParams.set("embedded", "1");
      link.href = target.href;
    }, true);
  }

  function injectBottomNavigation() {
    const items = [
      {
        key: "collection",
        href: "index.html",
        label: "收藏",
        pages: ["index.html", "car-detail.html", ""]
      },
      {
        key: "mine",
        href: "stats.html",
        label: "我的",
        pages: ["stats.html"]
      },
      {
        key: "games",
        href: "games.html",
        label: "游戏",
        pages: ["games.html", "guess.html", "make-game.html"]
      }
    ];
    const activeIndex = Math.max(0, items.findIndex(item => item.pages.includes(page)));
    const nav = document.createElement("nav");
    nav.className = "bottom-navigation";
    nav.setAttribute("aria-label", "主要页面");
    nav.style.setProperty("--active-offset", `${activeIndex * 100}%`);
    nav.innerHTML = `<span class="bottom-nav-indicator" aria-hidden="true"></span>` + items.map((item, index) => {
      const active = item.pages.includes(page);
      return `
        <a class="bottom-nav-item${active ? " is-active" : ""}" href="${item.href}" data-nav-index="${index}"${active ? ' aria-current="page"' : ""}>
          <span>${item.label}</span>
        </a>
      `;
    }).join("");
    nav.style.gridTemplateColumns = `repeat(${items.length}, minmax(0, 1fr))`;
    nav.querySelector(".bottom-nav-indicator").style.width = `calc(100% / ${items.length})`;
    document.body.append(nav);
  }

  function startPendingPageEntry() {
    if (!document.documentElement.classList.contains("fh-page-entering")) return;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => document.documentElement.classList.add("fh-page-enter-ready"));
    });
    window.setTimeout(() => {
      document.documentElement.classList.remove("fh-page-entering", "fh-page-enter-ready");
    }, motionQuery.matches ? 130 : 250);
  }

  function injectSettings() {
    const button = document.createElement("button");
    button.className = "global-settings-button";
    button.type = "button";
    button.setAttribute("aria-label", "设置");
    button.setAttribute("title", "设置");
    button.innerHTML = '<span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></span>';

    const dialog = document.createElement("dialog");
    dialog.className = "settings-dialog";
    dialog.setAttribute("aria-labelledby", "settingsTitle");
    dialog.innerHTML = `
      <form method="dialog" class="settings-panel">
        <header class="settings-heading">
          <div>
            <p>界面偏好</p>
            <h2 id="settingsTitle">设置</h2>
          </div>
          <button class="settings-close-button" type="submit" value="close" aria-label="关闭设置">×</button>
        </header>
        <fieldset class="settings-language" aria-describedby="nameLanguageHint">
          <legend>车厂名称显示</legend>
          <small id="nameLanguageHint">每个车厂只显示一个名称，不并排显示中英文</small>
          <div class="settings-segmented-control">
            <label>
              <input type="radio" name="nameLanguage" value="alternate"${settings.nameLanguage === "alternate" ? " checked" : ""}>
              <span>官方中英混合</span>
            </label>
            <label>
              <input type="radio" name="nameLanguage" value="english"${settings.nameLanguage === "english" ? " checked" : ""}>
              <span>全英文</span>
            </label>
          </div>
        </fieldset>
        <label class="settings-option">
          <span><strong>显示驱动方式</strong><small>在车辆卡片中显示 FWD、RWD 或 AWD</small></span>
          <input id="showDrivetrainSetting" type="checkbox"${settings.showDrivetrain ? " checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
        <label class="settings-option">
          <span><strong>显示国家</strong><small>在车辆卡片的信息行中显示国家或地区</small></span>
          <input id="showCountrySetting" type="checkbox"${settings.showCountry ? " checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
        <label class="settings-option">
          <span><strong>显示朗读按钮</strong><small>在车辆卡片中显示车型和车厂读音</small></span>
          <input id="showSpeechButtonsSetting" type="checkbox"${settings.showSpeechButtons ? " checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
        <label class="settings-option">
          <span><strong>显示联名车</strong><small>包含联动 DLC、Fanta 与 Trolli 联名车辆</small></span>
          <input id="showCollabCarsSetting" type="checkbox"${settings.showCollabCars ? " checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
        <label class="settings-option">
          <span><strong>显示预购奖励</strong><small>在收藏列表中包含预购奖励车辆</small></span>
          <input id="showPreorderCarsSetting" type="checkbox"${settings.showPreorderCars ? " checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
      </form>
    `;

    button.addEventListener("click", () => {
      button.classList.add("is-open");
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
    dialog.addEventListener("close", () => button.classList.remove("is-open"));
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("change", event => {
      if (event.target.name === "nameLanguage") settings.nameLanguage = event.target.value;
      if (event.target.id === "showDrivetrainSetting") settings.showDrivetrain = event.target.checked;
      if (event.target.id === "showCountrySetting") settings.showCountry = event.target.checked;
      if (event.target.id === "showSpeechButtonsSetting") settings.showSpeechButtons = event.target.checked;
      if (event.target.id === "showCollabCarsSetting") settings.showCollabCars = event.target.checked;
      if (event.target.id === "showPreorderCarsSetting") settings.showPreorderCars = event.target.checked;
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      applySettings(settings);
    });

    document.body.append(button, dialog);
  }

  function applySettings(value) {
    document.documentElement.classList.toggle("name-language-english", value.nameLanguage === "english");
    document.body.classList.add("compact-card-setting");
    document.body.classList.toggle("hide-drivetrain-setting", !value.showDrivetrain);
    document.body.classList.toggle("hide-speech-setting", !value.showSpeechButtons);
    window.fh6InterfaceSettings = { ...value };
    window.dispatchEvent(new CustomEvent("fh6:settings-change", { detail: { ...value } }));
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}");
      return {
        nameLanguage: saved.nameLanguage === "english" ? "english" : "alternate",
        showDrivetrain: saved.showDrivetrain === true,
        showCountry: saved.showCountry === true,
        showSpeechButtons: saved.showSpeechButtons === true,
        showCollabCars: saved.showCollabCars === true,
        showPreorderCars: saved.showPreorderCars === true
      };
    } catch {
      return {
        nameLanguage: "alternate",
        showDrivetrain: false,
        showCountry: false,
        showSpeechButtons: false,
        showCollabCars: false,
        showPreorderCars: false
      };
    }
  }
})();

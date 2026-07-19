(function () {
  const DEFAULT_TIMEOUT = 1600;
  const AUDIO_MANIFEST_URL = "./audio/tts/manifest.json";

  let voicesPromise = null;
  let activeElement = null;
  let manifestPromise = null;
  let currentAudio = null;

  function isSupported() {
    return "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  }

  function loadVoices() {
    if (!isSupported()) return Promise.reject(new Error("speech-not-supported"));
    if (voicesPromise) return voicesPromise;

    voicesPromise = new Promise(resolve => {
      const existing = window.speechSynthesis.getVoices();
      if (existing.length) {
        resolve(existing);
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener?.("voiceschanged", finish);
        resolve(window.speechSynthesis.getVoices());
      };

      window.speechSynthesis.addEventListener?.("voiceschanged", finish);
      window.setTimeout(finish, DEFAULT_TIMEOUT);
    });

    return voicesPromise;
  }

  function pickVoice(voices, lang) {
    if (!voices.length) return null;
    const target = String(lang || "").toLowerCase();
    return voices.find(voice => voice.lang.toLowerCase() === target) ||
      voices.find(voice => voice.lang.toLowerCase().startsWith(target.split("-")[0])) ||
      (target.startsWith("en") ? null : voices.find(voice => voice.lang.toLowerCase().startsWith("en"))) ||
      (target.startsWith("en") ? null : voices[0]);
  }

  function setActiveElement(element, active) {
    if (!element) return;
    element.classList.toggle("is-speaking", active);
    element.setAttribute("aria-pressed", active ? "true" : "false");
  }

  function stop() {
    if (isSupported()) window.speechSynthesis.cancel();
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio = null;
    }
    setActiveElement(activeElement, false);
    activeElement = null;
  }

  async function loadAudioManifest() {
    if (manifestPromise) return manifestPromise;

    manifestPromise = fetch(`${AUDIO_MANIFEST_URL}?v=${Date.now()}`, { cache: "no-store" })
      .then(response => (response.ok ? response.json() : {}))
      .catch(error => {
        console.warn("audio manifest not loaded:", error);
        return {};
      });

    return manifestPromise;
  }

  function getAudioUrl(manifest, audioId) {
    if (!audioId || !manifest) return "";
    if (typeof manifest[audioId] === "string") return manifest[audioId];
    return manifest.vehicles?.[audioId] || manifest.makers?.[audioId] || "";
  }

  function playAudio(url, element) {
    stop();
    activeElement = element || null;
    currentAudio = new Audio(url);
    currentAudio.preload = "auto";

    return new Promise((resolve, reject) => {
      currentAudio.addEventListener("play", () => setActiveElement(activeElement, true), { once: true });
      currentAudio.addEventListener("ended", () => {
        setActiveElement(activeElement, false);
        activeElement = null;
        currentAudio = null;
        resolve();
      }, { once: true });
      currentAudio.addEventListener("error", () => {
        setActiveElement(activeElement, false);
        activeElement = null;
        currentAudio = null;
        reject(new Error("audio-playback-failed"));
      }, { once: true });

      currentAudio.play().catch(reject);
    });
  }

  async function speak(text, options = {}) {
    const value = String(text || "").trim();
    if (!value) return;

    if (options.audioId) {
      const manifest = await loadAudioManifest();
      const audioUrl = getAudioUrl(manifest, options.audioId);
      if (audioUrl) {
        try {
          return await playAudio(audioUrl, options.activeElement);
        } catch (error) {
          console.warn("pre-generated audio failed, falling back to speech synthesis:", error);
        }
      }
    }

    if (!isSupported()) throw new Error("speech-not-supported");

    loadVoices().catch(() => {});
    const voices = window.speechSynthesis.getVoices();
    stop();

    const utterance = new SpeechSynthesisUtterance(value);
    const voice = pickVoice(voices, options.lang || "en-US");
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || options.lang || "en-US";
    utterance.rate = options.rate || 0.9;

    activeElement = options.activeElement || null;

    return new Promise((resolve, reject) => {
      utterance.onstart = () => setActiveElement(activeElement, true);
      utterance.onend = () => {
        setActiveElement(activeElement, false);
        activeElement = null;
        resolve();
      };
      utterance.onerror = event => {
        setActiveElement(activeElement, false);
        activeElement = null;
        const errorName = event.error || "speech-error";
        if (errorName === "interrupted" || errorName === "canceled") {
          resolve();
          return;
        }
        reject(new Error(errorName));
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  window.fh6Speech = {
    isSupported,
    loadAudioManifest,
    loadVoices,
    speak,
    stop
  };
}());

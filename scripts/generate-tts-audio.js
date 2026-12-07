import fs from "node:fs/promises";
import path from "node:path";

const API_KEY = process.env.TTS_API_KEY;
const API_BASE = (process.env.TTS_API_BASE || "").replace(/\/+$/g, "");
const MODEL = process.env.TTS_MODEL || "gemini-3.1-flash-tts-preview";
const TEXT = process.env.TTS_TEXT || "1968 Abarth 595 esseesse";
const VOICE = process.env.TTS_VOICE || "Puck";
const OUTPUT = process.env.TTS_OUTPUT || "audio/tts/1968-abarth-595-esseesse.mp3";

if (!API_KEY || !API_BASE) {
  console.error("Missing TTS_API_KEY or TTS_API_BASE environment variable.");
  process.exit(1);
}

async function main() {
  const buffer = await requestSpeech({ includeVoice: true }).catch(async error => {
    console.warn(`TTS request with voice failed: ${error.message}`);
    console.warn("Retrying without voice...");
    return requestSpeech({ includeVoice: false });
  });

  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, buffer);
  console.log(`Wrote ${OUTPUT} (${buffer.length} bytes)`);
}

async function requestSpeech({ includeVoice }) {
  const body = {
    model: MODEL,
    input: TEXT,
    Voice: VOICE,
    response_format: "mp3"
  };
  if (includeVoice) body.voice = VOICE;
  if (!includeVoice) delete body.Voice;

  const response = await fetch(`${API_BASE}/v1/audio/speech`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const contentType = response.headers.get("content-type") || "";
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${buffer.toString("utf8").slice(0, 500)}`);
  }

  if (contentType.includes("application/json")) {
    return parseJsonAudio(buffer);
  }

  if (!buffer.length) {
    throw new Error("empty audio response");
  }

  return buffer;
}

function parseJsonAudio(buffer) {
  const json = JSON.parse(buffer.toString("utf8"));
  const base64 = json.audio || json.data?.audio || json.data?.[0]?.audio || json.output?.audio;
  if (!base64) {
    throw new Error("JSON response did not contain audio data");
  }
  return Buffer.from(base64, "base64");
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});

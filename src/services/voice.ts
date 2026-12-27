import { execFile } from "node:child_process";
import { hindiForSpeech } from "../commerce/language.ts";

type Language = "hi-IN" | "en-IN";
let speaking = 0,
  recognizing = 0;
const failure = () => new Error("Voice service unavailable. Please use text.");

export async function speak(text: string, lang: Language): Promise<Buffer> {
  if (speaking >= 3 || !text.trim() || text.length > 1500) throw failure();
  speaking++;
  try {
    // No shell, no SSML, no directive syntax and no credentials in the child environment.
    const clean = (lang === "hi-IN" ? hindiForSpeech(text) : text)
      .replace(/[\p{Cc}\p{Cf}<>\[\]]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) throw failure();
    const wav = await new Promise<Buffer>((resolve, reject) => {
      const child = execFile(
        "espeak-ng",
        [
          "--stdin",
          "--stdout",
          "-b",
          "1",
          "-v",
          lang === "hi-IN" ? "hi" : "en-in",
          "-s",
          "152",
        ],
        {
          windowsHide: true,
          timeout: 7500,
          maxBuffer: 10 * 1024 * 1024,
          encoding: "buffer",
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            LANG: "C.UTF-8",
          },
        },
        (e, out) => (e ? reject(failure()) : resolve(out)),
      );
      child.stdin?.on("error", () => reject(failure()));
      child.stdin?.end(clean, "utf8");
    });
    // eSpeak emits placeholder lengths for non-seekable standard output.
    if (
      wav.length <= 44 ||
      wav.toString("ascii", 0, 4) !== "RIFF" ||
      wav.toString("ascii", 8, 16) !== "WAVEfmt " ||
      wav.toString("ascii", 36, 40) !== "data"
    )
      throw failure();
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.writeUInt32LE(wav.length - 44, 40);
    return wav;
  } catch {
    throw failure();
  } finally {
    speaking--;
  }
}

const types: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/flac": "flac",
};
function groqKey() {
  const base = process.env.LLM_BASE_URL;
  return (
    process.env.GROQ_API_KEY?.trim() ||
    (base &&
    URL.canParse(base) &&
    new URL(base).origin === "https://api.groq.com"
      ? process.env.LLM_API_KEY?.trim()
      : undefined)
  );
}
export function canTranscribe(): boolean {
  return Boolean(groqKey());
}
export async function transcribe(
  audio: Buffer,
  mime: string,
  lang: Language,
): Promise<string> {
  const type = mime.split(";")[0].trim().toLowerCase();
  if (
    !Object.hasOwn(types, type) ||
    !audio.length ||
    audio.length > 5 * 1024 * 1024 ||
    recognizing >= 3 ||
    !canTranscribe()
  )
    throw failure();
  recognizing++;
  try {
    const form = new FormData();
    form.set(
      "file",
      new Blob([new Uint8Array(audio)], { type }),
      "voice." + types[type],
    );
    form.set("model", "whisper-large-v3-turbo");
    form.set("language", lang === "hi-IN" ? "hi" : "en");
    form.set("response_format", "json");
    form.set("temperature", "0");
    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + groqKey(),
        },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        body: form,
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw failure();
    }
    const result = (await response.json()) as { text?: unknown };
    // A transcript is a draft only. Never normalize away invisible characters to create an approval.
    if (
      typeof result.text !== "string" ||
      !result.text.trim() ||
      result.text.length > 1500 ||
      /[\p{Cc}\p{Cf}]/u.test(result.text)
    )
      throw failure();
    return result.text.trim();
  } catch {
    throw failure();
  } finally {
    recognizing--;
  }
}

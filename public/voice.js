let stop = () => {};
export function silence() {
  stop();
  stop = () => {};
}
window.addEventListener("pagehide", silence);

export async function readReply(m, b, report) {
  const active = b.textContent === "Stop reading";
  silence();
  if (active) return;
  const lang =
    m.lang?.startsWith("hi") || /[\u0900-\u097f]/u.test(m.text)
      ? "hi-IN"
      : "en-IN";
  const synth = window.speechSynthesis;
  const local = synth?.getVoices().filter((v) => v.localService);
  const voice =
    lang === "en-IN" &&
    (local?.find((v) => v.lang === lang) ||
      local?.find((v) => v.lang.startsWith("en")));
  let audio, url;
  b.textContent = "Stop reading";
  const finish = () => {
    if (stop !== finish) return;
    stop = () => {};
    if (voice) synth.cancel();
    audio?.pause();
    if (url) URL.revokeObjectURL(url);
    b.textContent = "Read aloud";
  };
  stop = finish;
  const error = () => {
    if (stop !== finish) return;
    finish();
    report(
      "Could not play this reply. The written message is still available.",
    );
  };
  if (voice) {
    const u = new SpeechSynthesisUtterance(m.text);
    u.voice = voice;
    u.lang = voice.lang;
    u.onend = finish;
    u.onerror = error;
    synth.speak(u);
    return;
  }
  try {
    const res = await fetch("/api/voice/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang, text: m.text }),
    });
    if (!res.ok) throw Error();
    const blob = await res.blob();
    if (stop !== finish) return;
    url = URL.createObjectURL(blob);
    audio = new Audio(url);
    audio.onended = finish;
    audio.onerror = error;
    await audio.play();
  } catch {
    error();
  }
}

export function dictation({ msg, form, btn, el, ask, icon, pending }) {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const audio = window.MediaRecorder && navigator.mediaDevices?.getUserMedia;
  if (!Speech && !audio) return;
  const select = el(
    "select",
    "voice-language",
    new Option("English", "en-IN"),
    new Option("Hinglish", "hi-IN"),
  );
  select.setAttribute("aria-label", "Voice language");
  if (localStorage.getItem("twiggyVoice") === "hi-IN") select.value = "hi-IN";
  select.onchange = () => localStorage.setItem("twiggyVoice", select.value);
  const status = el("span", "voice-status");
  status.setAttribute("role", "status");
  let end,
    backup = false;
  function show(text) {
    status.textContent = text;
  }
  const mic = btn(
    icon("voice"),
    async () => {
      if (end) {
        end();
        return;
      }
      const lang = select.value;
      const remote = (!Speech || backup) && audio;
      if (remote) {
        const caps = await fetch("/api/voice").then((r) => r.json());
        if (!caps.backup) {
          backup = false;
          return show("Speech backup unavailable. Try typing your request.");
        }
      }
      if (
        !(await ask(
          "Start dictation?",
          remote
            ? "Send up to 12 seconds of audio to Groq for transcription? Tap the mic again to finish. Review before sending."
            : "Your browser may process audio online. Review your transcript before sending.",
          "Start",
        ))
      )
        return;
      if (!msg.isConnected) return;
      silence();
      let recognizer, stream, recorder, timer;
      const controller = new AbortController();
      const finish = () => {
        if (stop !== finish) return;
        stop = () => {};
        end = undefined;
        clearTimeout(timer);
        controller.abort();
        recognizer?.abort?.();
        if (recorder?.state === "recording") recorder.stop();
        stream?.getTracks().forEach((track) => track.stop());
        mic.classList.remove("listening");
        mic.setAttribute("aria-label", "Dictate a message");
        select.disabled = msg.readOnly = false;
      };
      stop = finish;
      const receive = (text) => {
        if (controller.signal.aborted) return;
        if (!text?.trim()) return failed();
        msg.value = text.trim().slice(0, msg.maxLength);
        msg.dataset.dictated = "true";
        show("Review your transcript before sending.");
        finish();
        msg.focus();
      };
      function failed() {
        if (controller.signal.aborted) return;
        backup = Boolean(!remote && audio);
        show(
          backup
            ? "No transcript. Tap the mic to try Groq or type instead."
            : "No transcript. Try typing instead.",
        );
        finish();
      }
      mic.classList.add("listening");
      mic.setAttribute("aria-label", "Stop dictation");
      select.disabled = msg.readOnly = true;
      show("Listening… Tap the mic to stop.");
      try {
        if (!remote) {
          recognizer = new Speech();
          recognizer.lang = lang;
          recognizer.onresult = (e) => receive(e.results[0][0].transcript);
          recognizer.onerror = recognizer.onend = failed;
          end = () => recognizer.stop();
          timer = setTimeout(failed, 20000);
          recognizer.start();
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (controller.signal.aborted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
        const parts = [];
        recorder.ondataavailable = (e) => parts.push(e.data);
        recorder.onerror = failed;
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          if (controller.signal.aborted) return;
          show("Transcribing…");
          end = finish;
          try {
            const res = await fetch("/api/voice/transcribe?lang=" + lang, {
              method: "POST",
              body: new Blob(parts, { type: recorder.mimeType }),
              signal: controller.signal,
            });
            if (!res.ok) throw Error();
            receive((await res.json()).text);
          } catch {
            failed();
          }
        };
        end = () => {
          clearTimeout(timer);
          if (recorder.state === "recording") recorder.stop();
        };
        recorder.start();
        timer = setTimeout(end, 12000);
      } catch {
        failed();
      }
    },
    "ghost",
  );
  mic.setAttribute("aria-label", "Dictate a message");
  mic.title = "Dictate and review your message";
  mic.disabled = select.disabled = pending;
  form.append(select, mic);
  return status;
}

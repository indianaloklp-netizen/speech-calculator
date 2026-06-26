/**
 * Nexus Calc — main application shell
 */

import { evaluateExpression, previewExpression } from "./engine.js";
import { playClick, playOperator, playEquals, playFunny, playClear, playSuccess } from "./sounds.js";
import { getSuggestions } from "./suggestions.js";
import {
  acquireMicrophoneStream,
  concatFinalTranscripts,
  concatInterimTranscripts,
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  speechRecognitionErrorMessage,
  stopMicrophoneStream,
  transcriptToExpr,
} from "./speech.js";

const STORAGE_HISTORY = "nexus-calc-history";
const STORAGE_THEME = "nexus-calc-theme";
const STORAGE_ACCENT = "nexus-calc-accent";
const STORAGE_SCI = "nexus-calc-sci";
const STORAGE_ANGLE = "nexus-calc-angle";

const math = window.math;

const els = {
  display: document.getElementById("display"),
  preview: document.getElementById("expr-preview"),
  suggestions: document.getElementById("suggestions"),
  historyList: document.getElementById("history-list"),
  keypad: document.getElementById("keypad"),
  btnMode: document.getElementById("btn-mode-toggle"),
  modeLabel: document.getElementById("mode-label"),
  btnDeg: document.getElementById("btn-deg-toggle"),
  angleLabel: document.getElementById("angle-label"),
  btnTheme: document.getElementById("btn-theme"),
  themeIcon: document.getElementById("theme-icon"),
  btnThemeMenu: document.getElementById("btn-theme-menu"),
  themeMenu: document.getElementById("theme-menu"),
  btnSound: document.getElementById("btn-sound"),
  soundIcon: document.getElementById("sound-icon"),
  btnCopy: document.getElementById("btn-copy"),
  btnVoice: document.getElementById("btn-voice"),
  voiceStatus: document.getElementById("voice-status"),
  btnHistorySave: document.getElementById("btn-history-save"),
  btnHistoryClear: document.getElementById("btn-history-clear"),
  toastContainer: document.getElementById("toast-container"),
};

let expression = "";
let memory = 0;
let scientificMode = true;
let angleMode = "rad";
let soundEnabled = true;
let recognition = null;
let micStream = null;
let voiceSessionActive = false;
let voiceUserCancelled = false;

/** @type {{ expr: string, result: string, ts: number }[]} */
let history = [];

function loadStored() {
  try {
    const h = localStorage.getItem(STORAGE_HISTORY);
    if (h) history = JSON.parse(h);
  } catch {
    history = [];
  }
  const theme = localStorage.getItem(STORAGE_THEME);
  if (theme === "light" || theme === "dark") {
    document.body.dataset.theme = theme;
  }
  const accent = localStorage.getItem(STORAGE_ACCENT);
  if (accent) document.body.dataset.accent = accent;
  const sci = localStorage.getItem(STORAGE_SCI);
  if (sci === "0") scientificMode = false;
  const ang = localStorage.getItem(STORAGE_ANGLE);
  if (ang === "deg" || ang === "rad") angleMode = ang;
}

function persistHistory() {
  try {
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history.slice(0, 80)));
  } catch {
    /* ignore quota */
  }
}

function toast(message, type = "info", duration = 2800) {
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = message;
  els.toastContainer.appendChild(t);
  const hide = () => {
    t.classList.add("hiding");
    setTimeout(() => t.remove(), 380);
  };
  setTimeout(hide, duration);
}

function sound(fn) {
  if (!soundEnabled) return;
  try {
    fn();
  } catch {
    /* ignore */
  }
}

function syncModeUi() {
  els.keypad.classList.toggle("scientific-hidden", !scientificMode);
  els.modeLabel.textContent = scientificMode ? "Scientific" : "Normal";
  els.angleLabel.textContent = angleMode === "deg" ? "DEG" : "RAD";
}

function syncThemeIcon() {
  els.themeIcon.textContent = document.body.dataset.theme === "light" ? "◑" : "◐";
}

function renderHistory() {
  els.historyList.innerHTML = "";
  history.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "history-item";
    li.innerHTML = `<div class="expr">${escapeHtml(item.expr || "—")}</div><div class="val">${escapeHtml(item.result)}</div>`;
    li.addEventListener("click", () => {
      expression = item.expr || "";
      updateDisplay();
      sound(playClick);
      toast("Loaded from history", "success", 1600);
    });
    li.style.animationDelay = `${Math.min(idx, 12) * 0.04}s`;
    els.historyList.appendChild(li);
  });
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateDisplay() {
  const disp = expression.trim() ? expression : "0";
  els.display.textContent = disp;

  const pv = previewExpression(math, expression, angleMode);
  els.preview.textContent = pv.ok && expression.trim() ? pv.preview : "";

  renderSuggestions();
}

function renderSuggestions() {
  els.suggestions.innerHTML = "";
  const items = getSuggestions(expression);
  items.forEach((text, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "suggestion-chip";
    b.textContent = text;
    b.style.animationDelay = `${i * 0.05}s`;
    b.addEventListener("click", () => {
      expression = text;
      updateDisplay();
      sound(playClick);
    });
    els.suggestions.appendChild(b);
  });
}

function appendToken(tok) {
  expression += tok;
  updateDisplay();
}

function handleClear() {
  expression = "";
  updateDisplay();
  sound(playClear);
  toast("Cleared", "info", 1400);
}

function handleBackspace() {
  expression = expression.slice(0, -1);
  updateDisplay();
  sound(playClick);
}

function handleParen(open) {
  appendToken(open ? "(" : ")");
  sound(playOperator);
}

function handlePercent() {
  const t = expression.trim();
  if (!t) {
    appendToken("0%");
  } else if (/[\d)]\s*$/.test(t)) {
    appendToken("%");
  } else {
    appendToken("(1/100)");
  }
  sound(playOperator);
}

function handleEquals() {
  const raw = expression.trim();
  if (!raw) {
    sound(playFunny);
    toast("Enter something spicy first 🌶️", "info");
    return;
  }

  const res = evaluateExpression(math, raw, angleMode);
  if (!res.ok) {
    els.display.classList.add("shake");
    setTimeout(() => els.display.classList.remove("shake"), 500);
    sound(playFunny);
    toast(res.error || "Invalid expression", "error", 3600);
    return;
  }

  sound(playEquals);
  toast("Computed ✨", "success", 1400);

  history.unshift({ expr: raw, result: String(res.value), ts: Date.now() });
  history = history.slice(0, 80);
  persistHistory();
  renderHistory();

  expression = String(res.value);
  updateDisplay();
}

function handlePow() {
  appendToken("^(");
  sound(playOperator);
}

function handleInv() {
  const raw = expression.trim();
  if (!raw) return;
  expression = `(1/(${raw}))`;
  updateDisplay();
  sound(playOperator);
}

function currentNumericOrZero() {
  const raw = expression.trim();
  if (!raw) return 0;
  const r = evaluateExpression(math, raw, angleMode);
  return r.ok ? r.numeric : 0;
}

function memoryOp(op) {
  const v = currentNumericOrZero();
  if (op === "mc") {
    memory = 0;
    toast("Memory cleared", "info");
    sound(playClear);
  } else if (op === "mr") {
    expression = String(memory);
    updateDisplay();
    toast("Memory recalled", "success");
    sound(playSuccess);
  } else if (op === "m-plus") {
    memory += v;
    toast(`M+ (${memory})`, "success");
    sound(playClick);
  } else if (op === "m-minus") {
    memory -= v;
    toast(`M− (${memory})`, "success");
    sound(playClick);
  }
}

function toggleScientific() {
  scientificMode = !scientificMode;
  localStorage.setItem(STORAGE_SCI, scientificMode ? "1" : "0");
  syncModeUi();
  sound(playClick);
}

function toggleAngle() {
  angleMode = angleMode === "deg" ? "rad" : "deg";
  localStorage.setItem(STORAGE_ANGLE, angleMode);
  syncModeUi();
  updateDisplay();
  sound(playOperator);
}

function toggleTheme() {
  document.body.dataset.theme = document.body.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(STORAGE_THEME, document.body.dataset.theme);
  syncThemeIcon();
  syncBrowserThemeColor();
  sound(playClick);
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  els.btnSound.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
  els.soundIcon.textContent = soundEnabled ? "🔊" : "🔇";
  if (soundEnabled) sound(playSuccess);
}

function copyResult() {
  const text = els.display.textContent?.trim() || "";
  navigator.clipboard.writeText(text).then(
    () => {
      toast("Copied to clipboard", "success");
      sound(playSuccess);
    },
    () => toast("Copy failed", "error")
  );
}

function openThemeMenu(open) {
  els.themeMenu.hidden = !open;
  els.btnThemeMenu.setAttribute("aria-expanded", open ? "true" : "false");
}

function setAccent(accent) {
  document.body.dataset.accent = accent;
  localStorage.setItem(STORAGE_ACCENT, accent);
  syncThemeMenuSelection();
  syncBrowserThemeColor();
  sound(playSuccess);
}

function bindKeys() {
  els.keypad.addEventListener("click", (e) => {
    const btn = e.target.closest(".key");
    if (!btn) return;

    const insert = btn.dataset.insert;
    const action = btn.dataset.action;

    if (insert !== undefined) {
      sound(playClick);
      if (insert === "pi") appendToken("pi");
      else if (insert === "e") appendToken("e");
      else appendToken(insert);
      return;
    }

    if (action === "clear") handleClear();
    else if (action === "backspace") {
      sound(playClick);
      handleBackspace();
    } else if (action === "paren-open") handleParen(true);
    else if (action === "paren-close") handleParen(false);
    else if (action === "percent") handlePercent();
    else if (action === "equals") handleEquals();
    else if (action === "pow") handlePow();
    else if (action === "inv") handleInv();
    else if (action?.startsWith("m")) {
      sound(playOperator);
      memoryOp(action);
    }
  });

  document.addEventListener("keydown", (e) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "Enter") {
      e.preventDefault();
      handleEquals();
      return;
    }
    if (e.key === "Escape") {
      handleClear();
      return;
    }
    if (e.key === "Backspace") {
      if (!e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleBackspace();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      const sel = window.getSelection()?.toString();
      if (!sel) {
        e.preventDefault();
        copyResult();
      }
      return;
    }

    if (e.altKey && e.key.toLowerCase() === "m") {
      e.preventDefault();
      toggleSound();
      return;
    }

    if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      toggleScientific();
      return;
    }
    if (e.key.toLowerCase() === "t" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      toggleTheme();
      return;
    }
    if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      toggleVoice();
      return;
    }

    const map = {
      "0": "0",
      "1": "1",
      "2": "2",
      "3": "3",
      "4": "4",
      "5": "5",
      "6": "6",
      "7": "7",
      "8": "8",
      "9": "9",
      "+": "+",
      "-": "-",
      "*": "*",
      "/": "/",
      ".": ".",
      "(": "(",
      ")": ")",
      "^": "^",
      "%": "%",
    };

    if (map[e.key]) {
      e.preventDefault();
      appendToken(map[e.key]);
      sound(playClick);
    }
  });
}

const VOICE_IDLE_HINT =
  "Tap Voice · allow microphone · speak e.g. “two plus three times four” or “square root of sixteen”";

function syncBrowserThemeColor() {
  const meta = document.getElementById("theme-color-meta");
  if (!meta) return;
  const bg = getComputedStyle(document.body).getPropertyValue("--bg0").trim();
  if (bg) meta.setAttribute("content", bg);
}

function syncThemeMenuSelection() {
  const current = document.body.dataset.accent || "cyan";
  els.themeMenu.querySelectorAll('[role="option"]').forEach((li) => {
    const sel = li.dataset.accent === current;
    li.setAttribute("aria-selected", sel ? "true" : "false");
  });
}

function stopVoiceUi() {
  voiceSessionActive = false;
  els.btnVoice.classList.remove("listening");
  els.btnVoice.setAttribute("aria-pressed", "false");
  els.voiceStatus.textContent = VOICE_IDLE_HINT;
  recognition = null;
}

async function toggleVoice() {
  if (!window.isSecureContext) {
    toast("Voice requires a secure origin (HTTPS) or localhost so the microphone can stay private.", "error", 4600);
    sound(playFunny);
    return;
  }

  if (!isSpeechRecognitionSupported()) {
    toast("Voice input needs a browser with Web Speech API (Chrome, Edge, or Safari).", "error");
    sound(playFunny);
    return;
  }

  if (voiceSessionActive && recognition) {
    voiceUserCancelled = true;
    try {
      recognition.abort();
    } catch {
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
    }
    return;
  }

  voiceUserCancelled = false;

  const mic = await acquireMicrophoneStream(micStream);
  if (!mic.ok) {
    toast(mic.message || "Microphone unavailable", "error", 5200);
    sound(playFunny);
    return;
  }
  micStream = mic.stream;

  const rec = createSpeechRecognition();
  if (!rec) {
    toast("Speech recognition failed to initialize", "error");
    sound(playFunny);
    return;
  }

  recognition = rec;
  voiceSessionActive = true;

  /** @type {string} Full finalized transcript for this session */
  let lastAggregateFinal = "";

  els.btnVoice.classList.add("listening");
  els.btnVoice.setAttribute("aria-pressed", "true");
  els.voiceStatus.textContent = "Listening… speak your expression";
  sound(playOperator);

  rec.onresult = (event) => {
    const interim = concatInterimTranscripts(event);
    lastAggregateFinal = concatFinalTranscripts(event);
    if (interim) els.voiceStatus.textContent = `… ${interim}`;
    else if (lastAggregateFinal) els.voiceStatus.textContent = lastAggregateFinal;
    else els.voiceStatus.textContent = "Listening… speak your expression";
  };

  rec.onerror = (event) => {
    const code = event.error || "";
    if (code === "aborted") {
      if (voiceUserCancelled) return;
    }
    if (code === "not-allowed" || code === "service-not-allowed") {
      stopMicrophoneStream(micStream);
      micStream = null;
    }
    const msg = speechRecognitionErrorMessage(code);
    if (msg) {
      toast(msg, code === "no-speech" ? "info" : "error", 4200);
    }
    if (code !== "aborted" && code !== "no-speech") {
      sound(playFunny);
    }
  };

  rec.onend = () => {
    if (!voiceUserCancelled) {
      const text = lastAggregateFinal.trim();
      if (text) {
        const added = transcriptToExpr(text);
        if (added) {
          expression += added;
          updateDisplay();
          toast(`Heard: “${text}” → ${added}`, "success", 3400);
          sound(playSuccess);
        } else {
          toast(`Could not map: “${text}”. Try “two plus three” or “square root of sixteen”.`, "info", 4200);
          sound(playFunny);
        }
      }
    }
    lastAggregateFinal = "";
    stopVoiceUi();
  };

  const startRec = () => {
    try {
      rec.start();
    } catch (err) {
      stopVoiceUi();
      const message = err?.message?.includes("already started") ? "Voice busy — try again." : "Could not start listening.";
      toast(message, "error");
      sound(playFunny);
    }
  };

  if (window.requestAnimationFrame) {
    requestAnimationFrame(() => setTimeout(startRec, 60));
  } else {
    setTimeout(startRec, 60);
  }
}

function setupVoice() {
  if (!isSpeechRecognitionSupported()) {
    els.voiceStatus.textContent = "Voice needs Chrome, Edge, or Safari over HTTPS.";
    els.btnVoice.disabled = true;
    return;
  }
  els.btnVoice.disabled = false;
  els.btnVoice.setAttribute("aria-pressed", "false");
  els.voiceStatus.textContent = VOICE_IDLE_HINT;
}

function bindChrome() {
  els.btnMode.addEventListener("click", toggleScientific);
  els.btnDeg.addEventListener("click", toggleAngle);
  els.btnTheme.addEventListener("click", toggleTheme);

  els.btnSound.addEventListener("click", toggleSound);

  els.btnCopy.addEventListener("click", copyResult);

  els.btnVoice.addEventListener("click", toggleVoice);

  els.btnThemeMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    openThemeMenu(els.themeMenu.hidden);
  });

  els.themeMenu.addEventListener("click", (e) => e.stopPropagation());

  els.themeMenu.querySelectorAll("li[data-accent]").forEach((li) => {
    li.addEventListener("click", () => {
      setAccent(li.dataset.accent);
      openThemeMenu(false);
    });
  });

  document.addEventListener("click", () => openThemeMenu(false));

  els.btnHistoryClear.addEventListener("click", () => {
    history = [];
    persistHistory();
    renderHistory();
    sound(playClear);
    toast("History cleared", "info");
  });

  els.btnHistorySave.addEventListener("click", () => {
    persistHistory();
    const raw = expression.trim();
    const res = evaluateExpression(math, raw, angleMode);
    if (raw && res.ok) {
      history.unshift({ expr: raw, result: String(res.value), ts: Date.now() });
      history = history.slice(0, 80);
      persistHistory();
      renderHistory();
    }
    toast("History saved to this device", "success");
    sound(playSuccess);
  });
}

function init() {
  if (!math) {
    els.display.textContent = "math.js failed to load";
    toast("Could not load math library — check network", "error", 6000);
    return;
  }

  window.addEventListener("pagehide", () => stopMicrophoneStream(micStream));

  loadStored();
  setupVoice();
  bindKeys();
  bindChrome();
  syncModeUi();
  syncThemeIcon();
  syncThemeMenuSelection();
  syncBrowserThemeColor();
  els.btnSound.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
  els.soundIcon.textContent = soundEnabled ? "🔊" : "🔇";
  updateDisplay();
  renderHistory();
}

init();

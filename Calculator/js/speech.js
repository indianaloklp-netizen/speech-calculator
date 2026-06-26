/** Microphone access, Web Speech API, and speech → expression parsing */

const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;

export function isSpeechRecognitionSupported() {
  return typeof SR() === "function";
}

/**
 * Request microphone access (required for reliable recognition on Chrome/Edge).
 * Keeps a single stream; caller should call stopMicrophoneStream when done.
 */
export async function acquireMicrophoneStream(existingStream) {
  if (existingStream) {
    const tracks = existingStream.getTracks();
    if (tracks.some((t) => t.readyState === "live")) {
      return { ok: true, stream: existingStream };
    }
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return { ok: false, code: "unsupported", message: "This browser does not expose the microphone API." };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    return { ok: true, stream };
  } catch (e) {
    const name = e?.name || "Error";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return { ok: false, code: "denied", message: "Microphone access was blocked. Allow the mic for this site in your browser settings." };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return { ok: false, code: "no_device", message: "No microphone was found. Plug in a mic and try again." };
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return { ok: false, code: "busy", message: "The microphone is in use by another app. Close it and try again." };
    }
    return { ok: false, code: "unknown", message: e?.message || "Could not open the microphone." };
  }
}

export function stopMicrophoneStream(stream) {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* ignore */
    }
  });
}

/**
 * Build a fresh recognition instance (avoids InvalidStateError after stop/onend on Chromium).
 */
export function createSpeechRecognition(lang = "en-US") {
  const Ctor = SR();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 5;
  return rec;
}

const WORD_NUM = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  won: "1",
  two: "2",
  to: "2",
  too: "2",
  three: "3",
  tree: "3",
  four: "4",
  for: "4",
  fore: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ate: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fourty: "40",
  fifty: "50",
  sixty: "60",
  seventy: "70",
  eighty: "80",
  ninety: "90",
  hundred: "100",
};

const WORD_OP = {
  plus: "+",
  add: "+",
  and: "+",
  minus: "-",
  subtract: "-",
  negative: "-",
  times: "*",
  multiply: "*",
  multiplied: "*",
  x: "*",
  divide: "/",
  divided: "/",
  division: "/",
  over: "/",
  percent: "%",
  percentage: "%",
  power: "^",
  raised: "^",
  exponent: "^",
  dot: ".",
  point: ".",
  decimal: ".",
  pi: "pi",
  pie: "pi",
  e: "e",
  open: "(",
  close: ")",
  left: "(",
  right: ")",
  bracket: "(",
  parens: "(",
  parenthesis: "(",
  sine: "sin(",
  sign: "sin(",
  cosine: "cos(",
  cosign: "cos(",
  tangent: "tan(",
  natural: "ln(",
  ln: "ln(",
  logarithm: "log10(",
  log: "log10(",
  square: "sqrt(",
  route: "sqrt(",
  root: "sqrt(",
  sq: "sqrt(",
  factorial: "factorial(",
  factorials: "factorial(",
};

const FILLERS = new Set([
  "the",
  "a",
  "an",
  "by",
  "of",
  "is",
  "equals",
  "equal",
  "calculate",
  "what",
  "give",
  "me",
  "please",
  "okay",
  "ok",
  "uh",
  "um",
  "like",
  "just",
  "can",
  "you",
  "compute",
  "hey",
  "siri",
  "alexa",
]);

function applyPhrasePatterns(s) {
  let t = s;

  t = t.replace(/\bdouble\s+(\d+)\b/g, (_, n) => String(Number(n) * 2));
  t = t.replace(/\btriple\s+(\d+)\b/g, (_, n) => String(Number(n) * 3));

  t = t.replace(/\b(\d+(?:\.\d+)?)\s+percent\b/g, "$1%");
  t = t.replace(/\bpercent\s+of\s+(\d+(?:\.\d+)?)\b/g, "($1/100)");

  t = t.replace(/\bsquare\s+root\s+of\s+(\d+(?:\.\d+)?)\b/g, "sqrt($1)");
  t = t.replace(/\bsquare\s+root\s+of\s+/g, "sqrt(");

  t = t.replace(/\blog\s+base\s+10\s+of\s+(\d+(?:\.\d+)?)\b/g, "log10($1)");
  t = t.replace(/\bcommon\s+log\s+of\s+(\d+(?:\.\d+)?)\b/g, "log10($1)");

  t = t.replace(/\bnatural\s+log\s+of\s+(\d+(?:\.\d+)?)\b/g, "ln($1)");
  t = t.replace(/\bln\s+of\s+(\d+(?:\.\d+)?)\b/g, "ln($1)");

  t = t.replace(/\b(sin|cos|tan|asin|acos|atan)\s+of\s+(\d+(?:\.\d+)?)\b/g, "$1($2)");

  t = t.replace(/\bmultiplied\s+by\b/g, "*");
  t = t.replace(/\bdivided\s+by\b/g, "/");
  t = t.replace(/\bto\s+the\s+power\s+of\b/g, "^");
  t = t.replace(/\bto\s+the\b/g, "^");

  return t;
}

function tokenizeWords(text) {
  return text
    .toLowerCase()
    .replace(/[×]/g, " times ")
    .replace(/[÷]/g, " divided by ")
    .replace(/[−–—]/g, " minus ")
    .replace(/[*]/g, " times ")
    .replace(/[/]/g, " divided by ")
    .replace(/[+]/g, " plus ")
    .replace(/[%(,),^]/g, " $& ")
    .replace(/[^a-z0-9.%^*+\-/\s()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function balanceOuterParens(expr) {
  let open = 0;
  for (const ch of expr) {
    if (ch === "(") open += 1;
    else if (ch === ")") open -= 1;
  }
  if (open > 0) return expr + ")".repeat(open);
  return expr;
}

/**
 * Map spoken math to a calculator expression string.
 */
export function transcriptToExpr(transcript) {
  const base = transcriptToExprRaw(transcript);
  const merged = balanceOuterParens(base);
  return merged.replace(/\)\(/g, ")*(");
}

function transcriptToExprRaw(transcript) {
  let s = String(transcript ?? "").trim();
  if (!s) return "";

  s = s.toLowerCase();
  s = applyPhrasePatterns(s);

  const parts = [];
  const tokens = tokenizeWords(s);

  for (const raw of tokens) {
    const t = raw.replace(/[,;]/g, "");

    if (/^\d+(\.\d+)?$/.test(t)) {
      parts.push(t);
      continue;
    }
    if (t === "%" || t === "^" || t === "(" || t === ")" || t === "+" || t === "-" || t === "*" || t === "/") {
      parts.push(t);
      continue;
    }

    if (WORD_NUM[t]) {
      parts.push(WORD_NUM[t]);
      continue;
    }
    if (WORD_OP[t]) {
      parts.push(WORD_OP[t]);
      continue;
    }

    if (FILLERS.has(t)) continue;

    if (t === "squared") {
      parts.push("^2");
      continue;
    }
    if (t === "cubed") {
      parts.push("^3");
      continue;
    }
  }

  let out = parts.join("");
  return out.replace(/\)\(/g, ")*(");
}

export function pickBestTranscript(event) {
  let best = "";
  let bestScore = -1;
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const res = event.results[i];
    for (let j = 0; j < res.length; j += 1) {
      const alt = res[j];
      const conf = typeof alt.confidence === "number" ? alt.confidence : 0;
      const score = conf * 1000 + alt.transcript.trim().length;
      if (score > bestScore) {
        bestScore = score;
        best = alt.transcript;
      }
    }
  }
  return best.trim();
}

/** Join all finalized segments in order (best for `continuous: false` sessions). */
export function concatFinalTranscripts(event) {
  let s = "";
  for (let i = 0; i < event.results.length; i += 1) {
    const res = event.results[i];
    if (!res.isFinal) continue;
    const piece = res[0]?.transcript || "";
    s += piece;
  }
  return s.trim();
}

/** Live preview from non-final results. */
export function concatInterimTranscripts(event) {
  let s = "";
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const res = event.results[i];
    if (res.isFinal) continue;
    s += res[0]?.transcript || "";
  }
  return s.trim();
}

export function speechRecognitionErrorMessage(code) {
  switch (code) {
    case "not-allowed":
      return "Microphone permission denied. Allow mic access for this site.";
    case "aborted":
      return "";
    case "no-speech":
      return "No speech detected. Try again a little closer to the mic.";
    case "audio-capture":
      return "No microphone signal. Check that your mic is connected and not muted.";
    case "network":
      return "Voice service needs a network connection. Check your connection.";
    case "service-not-allowed":
      return "Speech recognition is disabled in this browser or environment.";
    default:
      return code ? `Voice error: ${code}` : "Voice recognition failed.";
  }
}

/** Web Audio–based UI sounds (no external assets). */

let audioCtx = null;

function getCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function resume() {
  const ctx = getCtx();
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}

function beep({ freq = 440, duration = 0.06, type = "sine", gain = 0.06, slide = 0 }) {
  resume();
  const ctx = getCtx();
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slide !== 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ctx.currentTime + duration);
  }
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + duration + 0.02);
}

export function playClick() {
  beep({ freq: 720, duration: 0.038, type: "triangle", gain: 0.045 });
}

export function playOperator() {
  beep({ freq: 520, duration: 0.045, type: "square", gain: 0.03 });
}

export function playEquals() {
  resume();
  const ctx = getCtx();
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    const t0 = ctx.currentTime + i * 0.045;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.22);
  });
}

/** Satisfying “bonus” sound for errors / Easter eggs */
export function playFunny() {
  beep({ freq: 180, duration: 0.12, type: "sawtooth", gain: 0.04, slide: -80 });
  setTimeout(() => beep({ freq: 220, duration: 0.14, type: "triangle", gain: 0.045, slide: 120 }), 90);
}

export function playClear() {
  beep({ freq: 880, duration: 0.06, type: "sine", gain: 0.04, slide: -400 });
}

export function playSuccess() {
  beep({ freq: 990, duration: 0.06, type: "triangle", gain: 0.05 });
  setTimeout(() => beep({ freq: 1320, duration: 0.08, type: "sine", gain: 0.045 }), 70);
}

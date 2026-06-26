/** Expression normalization and safe evaluation via math.js */

function preprocessPercent(expr) {
  let s = expr;
  const re = /(\d+\.?\d*)\s*%/g;
  s = s.replace(re, "($1/100)");
  return s;
}

export function normalizeExpr(raw) {
  let s = String(raw ?? "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\s+/g, "");
  s = preprocessPercent(s);
  return s;
}

function buildTrigScope(math, angleMode) {
  const toRad = angleMode === "deg" ? (x) => math.multiply(x, math.divide(math.pi, 180)) : (x) => x;
  const fromRad = angleMode === "deg" ? (x) => math.multiply(x, math.divide(180, math.pi)) : (x) => x;

  return {
    sin: (x) => math.sin(toRad(x)),
    cos: (x) => math.cos(toRad(x)),
    tan: (x) => math.tan(toRad(x)),
    asin: (x) => fromRad(math.asin(x)),
    acos: (x) => fromRad(math.acos(x)),
    atan: (x) => fromRad(math.atan(x)),
  };
}

export function evaluateExpression(math, rawExpr, angleMode) {
  const expr = normalizeExpr(rawExpr);
  if (!expr.trim()) {
    return { ok: true, value: 0, numeric: 0 };
  }

  const trig = buildTrigScope(math, angleMode);
  const scope = {
    ...trig,
    ln: (x) => math.log(x),
    log10: (x) => math.log10(x),
    factorial: (x) => math.factorial(x),
  };

  try {
    const compiled = math.compile(expr);
    const result = compiled.evaluate(scope);
    const numeric = typeof result === "number" && Number.isFinite(result) ? result : Number(math.number(result));

    if (!Number.isFinite(numeric)) {
      return { ok: false, error: "Result is not a finite number" };
    }
    const formatted = math.format(numeric, { precision: 14 });

    return { ok: true, value: formatted, numeric };
  } catch (e) {
    return { ok: false, error: e.message || "Invalid expression" };
  }
}

export function previewExpression(math, rawExpr, angleMode) {
  const expr = normalizeExpr(rawExpr);
  if (!expr.trim()) return { ok: true, preview: "" };
  const quick = evaluateExpression(math, rawExpr, angleMode);
  if (!quick.ok) return { ok: false, preview: "…" };
  return { ok: true, preview: `≈ ${quick.value}` };
}

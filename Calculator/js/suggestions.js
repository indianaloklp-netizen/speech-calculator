/** Lightweight “AI-style” continuation hints from expression shape. */

const STARTERS = ["2+2", "sqrt(16)", "sin(pi/2)", "log10(100)", "10^2", "(22/7)*r"];

export function getSuggestions(exprRaw) {
  const expr = String(exprRaw ?? "").trim();

  if (!expr) {
    return STARTERS.slice(0, 4);
  }

  const last = expr.slice(-1);
  const suggestions = new Set();

  if (/[\d.)ei]\s*$/i.test(expr) || expr.endsWith("pi")) {
    suggestions.add(`${expr}+`);
    suggestions.add(`${expr}-`);
    suggestions.add(`${expr}*`);
    suggestions.add(`${expr}/`);
    suggestions.add(`${expr}^`);
    suggestions.add(`${expr}%`);
  }

  if (/[+\-*/^(]$/.test(expr) || expr.endsWith(",")) {
    suggestions.add(`${expr}(`);
    suggestions.add(`${expr}pi`);
    suggestions.add(`${expr}sqrt(`);
    suggestions.add(`${expr}sin(`);
  }

  if (/^\d+$/.test(expr)) {
    suggestions.add(`${expr}!`);
  }

  // Pattern completes
  if (/sin\([^)]*$/.test(expr)) suggestions.add(`${expr})`);
  if (/sqrt\([^)]*$/.test(expr)) suggestions.add(`${expr})`);

  const list = [...suggestions];
  return list.slice(0, 6);
}

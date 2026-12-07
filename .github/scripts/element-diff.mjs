// Finds what changed between two renderings of one page, element by element. App-agnostic, like artboards.mjs.

/** Runs in the page: every visible element with its own text, a data-slot, or that is an image, icon or input, in document order, as {key, text, x, top, width, height, gap}. `gap` is the distance from the previous recorded element (top to top when that one contains this one), so a shift of everything below a change is not repeated. Uses nothing outside itself. */
export function measureElements() {
  const round = (n) => Math.round(n * 10) / 10;
  const out = [];
  let previous = null;
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("svg") !== null && el.tagName.toLowerCase() !== "svg") continue;
    if (!el.checkVisibility() || el.getClientRects().length === 0) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
    const tag = el.tagName.toLowerCase();
    const media = ["img", "svg", "input", "textarea", "select"].includes(tag) || el.getAttribute("role") === "img";
    if (!text && !el.dataset.slot && !media) continue;
    const r = el.getBoundingClientRect();
    const part = el.dataset.slot ?? el.getAttribute("role") ?? el.getAttribute("aria-label");
    out.push({
      key: part ? `${tag}:${part}` : tag,
      text,
      x: round(r.left),
      top: round(r.top),
      width: round(r.width),
      height: round(r.height),
      gap: previous === null ? null : round(previous.el.contains(el) ? r.top - previous.top : r.top - previous.bottom),
    });
    previous = { el, top: r.top, bottom: r.bottom };
  }
  return out;
}

/** True when `a` and `b` (elements of the two pages, already matched by key) differ: other text, or x, width, height or gap over 1px. `top` is never compared; a null gap (the first element) is not either. */
function differs(a, b) {
  if (a.text !== b.text) return true;
  return ["x", "width", "height", "gap"].some((p) => a[p] !== null && b[p] !== null && Math.abs(a[p] - b[p]) > 1);
}

/** Lines the two lists up by `key` (longest common subsequence) and returns {changed: [{before, after}], added: [after], removed: [before]}. Pure. */
export function diffElements(before, after) {
  const n = before.length;
  const m = after.length;
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = before[i].key === after[j].key ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const result = { changed: [], added: [], removed: [] };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i].key === after[j].key) {
      if (differs(before[i], after[j])) result.changed.push({ before: before[i], after: after[j] });
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) result.removed.push(before[i++]);
    else result.added.push(after[j++]);
  }
  result.removed.push(...before.slice(i));
  result.added.push(...after.slice(j));
  return result;
}

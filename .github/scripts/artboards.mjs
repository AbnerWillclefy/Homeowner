// Renders design artboards (docs/design/**/*.dc.html) outside the design canvas and pairs them with the app's screenshots.
// Nothing here knows about one app: the caller passes the artboard directory, its files and its viewport.
import { appendFileSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ORIGIN = "http://artboard.test";
const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const RUNTIME = here("./dc-runtime.js");
const BEDROCK = here("../../docs/design/bedrock");

/** Makes a phone artboard's fixed 390 x 844 frame with an inner scroller grow to the page, like the app shot (the files are not edited), by the app folder under docs/design. A Homeowner frame with an open overlay keeps its phone height: the app shoots a Sheet or Dialog at the viewport, and its scrim covers only that. */
export const PHONE_CSS = {
  homeowner:
    ".hm-phone{height:auto;min-height:100vh;overflow:visible}.hm-scroll{overflow:visible;flex:none}.en-flow{position:relative;min-height:100vh;overflow:visible}" +
    ".hm-phone:has(>.hm-overlay){height:100vh;min-height:0;overflow:hidden}.hm-phone:has(>.hm-overlay) .hm-scroll{overflow-y:auto;flex:1}",
  revenue: ".rv-phone{width:auto;height:auto;min-height:100vh;overflow:visible}.rv-phone__scroll{overflow:visible;flex:none}.en-flow{position:relative;min-height:100vh;overflow:visible}",
};

/** The file on disk behind a URL path of the artboard origin, or null for a path outside the allowed directories. `bedrock` is where `ds/bedrock/` is read from. */
export function artboardPath(dir, urlPath, bedrock = BEDROCK) {
  const name = decodeURIComponent(urlPath).replace(/^\/+/, "");
  if (name.split("/").includes("..")) return null;
  if (name === "support.js") return RUNTIME;
  const [base, rest] = name.startsWith("ds/bedrock/") ? [bedrock, name.slice("ds/bedrock/".length)] : [dir, name];
  const file = resolve(base, rest);
  return file.startsWith(resolve(base) + sep) ? file : null;
}

/** The first leftover of the template language in the rendered HTML, or null when it is clean. */
export function leftoversIn(html) {
  return ["{{", "<sc-if", "<sc-for"].find((marker) => html.includes(marker)) ?? null;
}

/** Answers one request of the artboard origin from `dir`. A stylesheet that is not there is added to `missing`: the runtime resolves a failed stylesheet quietly, so only this keeps an unstyled artboard from passing. */
export async function serveArtboard(route, dir, missing, bedrock) {
  const request = route.request();
  const path = new URL(request.url()).pathname;
  const found = artboardPath(dir, path, bedrock);
  const notFound = () => {
    if (request.resourceType() === "stylesheet") missing.push(path);
    return route.fulfill({ status: 404, body: "not found" });
  };
  if (!found) return notFound();
  return route.fulfill({ path: found, status: 200 }).catch(notFound);
}

/** Shoots `file` of `dir` into `path` (only renders it without one) at `viewport`. `css` is added after the render, to reshape a fixed frame without editing the file. `query` ("?view=empty") sets props of the artboard, `bedrock` is the directory `ds/bedrock/` is read from. Throws "<file>: ..." when the artboard breaks. */
export async function shootArtboard(page, dir, file, viewport, path, css = "", { query = "", bedrock } = {}) {
  const errors = [];
  const missing = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${ORIGIN}/**`, (route) => serveArtboard(route, dir, missing, bedrock));
  await page.setViewportSize(viewport);
  await page.goto(`${ORIGIN}/${file}${query}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.documentElement.dataset.dc, null, { timeout: 10000 }).catch(() => {
    throw new Error(`${file}: the artboard never finished rendering${errors.length ? `: ${errors.join("; ")}` : ""}`);
  });
  await page.evaluate(() => document.fonts.ready);
  const { state, message, html } = await page.evaluate(() => ({
    state: document.documentElement.dataset.dc,
    message: document.documentElement.dataset.dcError,
    html: document.body.innerHTML,
  }));
  if (missing.length) throw new Error(`${file}: stylesheet not found: ${missing.join(", ")}`);
  if (errors.length) throw new Error(`${file}: page error: ${errors.join("; ")}`);
  if (state !== "done") throw new Error(`${file}: ${message}`);
  const left = leftoversIn(html);
  if (left) throw new Error(`${file}: the rendered artboard still contains ${left}`);
  // Before `css`: the artboard is checked as its own CSS renders it, so the phone overrides cannot cause or hide a failure.
  const key = `${basename(dir)}/${file}`;
  const failures = heightFailures(key, (await page.evaluate(measureHeights)).filter(({ declared, rendered }) => undersized(declared, rendered)), HEIGHT_EXEMPT);
  if (failures.length) throw new Error(failures.join("; "));
  if (css) await page.addStyleTag({ content: css });
  // A viewport as tall as the page, like the app shot.
  await page.setViewportSize({ ...viewport, height: await page.evaluate(() => document.documentElement.scrollHeight) });
  if (path) await page.screenshot({ path });
}

/** True when an element declaring `declared` px renders at 0 or shorter than that; the margin absorbs sub-pixel rounding. */
export function undersized(declared, rendered) {
  return rendered === 0 || rendered < declared - 0.5;
}

/** The axe rules that fail a Homeowner screen or artboard (ADR 0042): text contrast and touch size, the two the maintainer's own use needs. Revenue's artboards keep every serious or critical rule. `target-size` does nothing if axe leaves it off by default; it is the only touch gate on a screen, which has no 48px measure. */
export const PWA_AXE_RULES = ["color-contrast", "target-size"];

/** Artboards ("<app dir>/<file>" → reason) that render shorter than they declare and cannot be fixed. It may only shrink: at most MAX_HEIGHT_EXEMPT entries, and an entry that renders clean fails. */
export const HEIGHT_EXEMPT = {};
export const MAX_HEIGHT_EXEMPT = 0;

/** The messages for the undersized elements `found` ({description, declared, rendered}) of `key`; an exempt key gives none, and gives a "remove it" message when it found nothing. */
export function heightFailures(key, found, exempt) {
  if (key in exempt) return found.length ? [] : [`${key}: renders every declared height, remove it from HEIGHT_EXEMPT`];
  return found.map(({ description, declared, rendered }) => `${key}: ${description} declares ${declared}px but renders ${rendered}px`);
}

/** Runs in the page: every visible element with a literal px height or min-height, as {description, declared, rendered}. Uses nothing outside itself. shortcut: var() heights are skipped and the cascade is approximated by document order, resolve var() through a probe element when token heights need checking. */
export function measureHeights() {
  const px = (v) => (typeof v === "string" && /^\d+(\.\d+)?px$/.test(v.trim()) ? parseFloat(v) : null);
  const rules = [];
  const collect = (list) => {
    for (const rule of list) {
      // Style rules also have a (nesting) cssRules in Chromium, so test for them first.
      if (rule.selectorText && rule.style) rules.push(rule);
      else if (rule.cssRules && (!rule.conditionText || matchMedia(rule.conditionText).matches)) collect(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      collect(sheet.cssRules);
    } catch {
      // The Google Fonts sheet is cross-origin and its cssRules throws.
    }
  }
  const declaredOf = (el) => {
    const inline = px(el.style.height) ?? px(el.style.minHeight);
    if (inline !== null) return inline;
    let found = null;
    for (const rule of rules) {
      let hit = false;
      try {
        hit = el.matches(rule.selectorText);
      } catch {
        // A selector this browser cannot parse never matches.
      }
      if (hit) found = px(rule.style.height) ?? px(rule.style.minHeight) ?? found;
    }
    return found;
  };
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!el.checkVisibility()) continue;
    const declared = declaredOf(el);
    if (declared === null) continue;
    const max = px(getComputedStyle(el).maxHeight);
    if (max !== null && max < declared) continue;
    out.push({
      description: `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join("")}> "${(el.textContent ?? "").trim().slice(0, 30)}"`,
      declared,
      rendered: el.getBoundingClientRect().height,
    });
  }
  return out;
}

/** The failure message when the page is wider than the viewport, naming the widest offender; null when it fits. `measured` is {scrollWidth, innerWidth, offenders: [{description, right}]}. */
export function overflowOf(route, { scrollWidth, innerWidth, offenders }) {
  if (scrollWidth <= innerWidth) return null;
  const widest = offenders.reduce((a, b) => (b.right > a.right ? b : a), { description: "unknown", right: 0 });
  return `${route} scrolls sideways: page is ${scrollWidth}px wide in a ${innerWidth}px viewport; widest element ${widest.description} ends at ${Math.round(widest.right)}px`;
}

/** Runs in the page: the widths and the elements that end past the viewport. */
export function measureOverflow() {
  const offenders = [...document.querySelectorAll("body *")]
    .map((el) => ({ el, right: el.getBoundingClientRect().right }))
    .filter(({ right }) => right > window.innerWidth)
    .map(({ el, right }) => ({
      description: `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join("")}> "${(el.textContent ?? "").trim().slice(0, 30)}"`,
      right,
    }));
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, offenders };
}

/** The design elements measured against the app's, by role. `design` is a CSS selector list of the artboards' classes (Homeowner's hm-*, Bedrock's br-*, and the layout classes of Revenue's artboards: rv-head and rv-phone__head for the page header, rv-period and the calendar button in rv-head for the month picker, which the canvas gives no hm-* or br-* class), `app` the `data-slot` Bedrock sets on the component root (bedrock/src; renaming one is a breaking change). `bedrock` says the app side is a Bedrock component, so a difference there is fixed in Bedrock. Roles an app does not render through Bedrock yet (web: list, row, field, segmented-control) show as count mismatches until those screens move to Bedrock (ADR 0030); MEASURE_EXEMPT names the tickets (ADR 0037). The bottom-bar app selector skips a page with a scrim, and the card one skips its cards (a Sheet's or Dialog's own still count): none of the Sheet or Dialog artboards draws the bar behind its overlay, while the app keeps it mounted. shortcut: bottom-bar, card, list, row and section-heading skip the page behind a scrim, and list, row, page-header, section-heading, bottom-bar and card skip the page behind the rank-up moment; extend it when another role's page-behind count stops being on main. */
/** The page behind the rank-up moment (a full screen with no scrim) is not measured: its artboard draws only the moment. */
const NOT_RANK_UP = ":root:not(:has([data-slot=rank-up]))";
/** Also not measured: the page behind a Sheet or Dialog's scrim, which no artboard draws; the overlay's own content still counts. */
const NOT_BEHIND_SCRIM = ":root:not(:has([data-slot=rank-up], [data-slot=scrim]))";
const IN_OVERLAY = (slot) => `[data-slot=sheet] [data-slot=${slot}], [data-slot=dialog] [data-slot=${slot}]`;
export const ROLES = [
  { role: "list", design: ".hm-list, .br-list", app: `${NOT_BEHIND_SCRIM} [data-slot=list], ${IN_OVERLAY("list")}`, bedrock: true },
  { role: "row", design: ".hm-item, .br-listrow", app: `${NOT_BEHIND_SCRIM} [data-slot=row], ${NOT_BEHIND_SCRIM} [data-slot=list-row], ${IN_OVERLAY("row")}, ${IN_OVERLAY("list-row")}`, bedrock: true },
  { role: "page-header", design: ".hm-head, .rv-head, .rv-phone__head", app: NOT_RANK_UP + " [data-slot=page-header]", bedrock: true },
  { role: "search-field", design: ".br-search__box", app: "[data-slot=search-field]", bedrock: true },
  { role: "sheet", design: ".hm-sheet, .br-sheet", app: "[data-slot=sheet]", bedrock: true },
  { role: "dialog", design: ".hm-dialog, .br-dialog", app: "[data-slot=dialog]", bedrock: true },
  { role: "toast", design: ".hm-toast, .br-toast", app: "[data-slot=toast]", bedrock: true },
  { role: "field", design: ".hm-field, .br-field, .rv-period, .rv-head .rv-tools > .br-btn:has(> .ri-calendar)", app: "[data-slot=field]", bedrock: true },
  { role: "segmented-control", design: ".hm-seg, .br-seg", app: "[data-slot=segmented-control]", bedrock: true },
  { role: "bottom-bar", design: ".br-bottombar", app: ":root:not(:has([data-slot=scrim], [data-slot=rank-up])) [data-slot=bottom-bar]", bedrock: true },
  { role: "choice-group", design: ".br-choices", app: "[data-slot=choice-group]", bedrock: true },
  { role: "step-indicator", design: ".br-step-indicator", app: "[data-slot=step-indicator]", bedrock: true },
  { role: "card", design: ".br-card", app: ":root:not(:has([data-slot=scrim], [data-slot=rank-up])) [data-slot=card], [data-slot=sheet] [data-slot=card], [data-slot=dialog] [data-slot=card]", bedrock: true },
  { role: "scrim", design: ".hm-overlay", app: "[data-slot=scrim]", bedrock: true },
  // `.hm-label` is also a field label and a fieldset legend, so only a span first in a stack counts as a heading.
  { role: "section-heading", design: ".hm-sechead, .hm-stack > span.hm-label:first-child", app: `${NOT_BEHIND_SCRIM} [data-slot=section-heading], [data-slot=rank-up] [data-slot=section-heading], ${IN_OVERLAY("section-heading")}`, bedrock: true },
];

/** The selector of each role for one side, `side` being "app" or "design": what `measureBoxes` takes. */
export function roleSelectors(side) {
  return Object.fromEntries(ROLES.map((r) => [r.role, r[side]]));
}

/** Runs in the page: for each role of `selectors` ({role: css}), the visible matches in document order as {x, width, height, gap}. `gap` is the distance below the previous match of the role, null for the first; no absolute y, so a header shift is not repeated down the page. Uses nothing outside itself. */
export function measureBoxes(selectors) {
  const round = (n) => Math.round(n * 10) / 10;
  return Object.fromEntries(
    Object.entries(selectors).map(([role, selector]) => {
      let previous = null;
      const boxes = [...document.querySelectorAll(selector)]
        .filter((el) => el.checkVisibility() && el.getClientRects().length > 0)
        .map((el) => {
          const r = el.getBoundingClientRect();
          // .rv-phone__head and .hm-head carry the page inset as padding; the app's header sits inside it, so measure their content box.
          const css = el.matches(".rv-phone__head, .hm-head") ? getComputedStyle(el) : null;
          const pad = (k) => (css ? parseFloat(css[k]) : 0);
          const box = { x: round(r.left + pad("paddingLeft")), width: round(r.width - pad("paddingLeft") - pad("paddingRight")), height: round(r.height - pad("paddingTop") - pad("paddingBottom")), gap: previous === null ? null : round(r.top - previous) };
          previous = r.bottom;
          return box;
        });
      return [role, boxes];
    }),
  );
}

/** Compares measured boxes ({role: [{x, width, height, gap}]}) role by role and index (measureFailures then tells main's differences from new ones). `diffs` holds every difference strictly over `threshold` px, and a different count as {role, prop: "count", app, design}; `small` counts the other non-zero ones. A gap that is null on either side (the first element) is not compared. */
export function compareBoxes(app, design, threshold = 4) {
  const diffs = [];
  let small = 0;
  for (const role of new Set([...Object.keys(app), ...Object.keys(design)])) {
    const a = app[role] ?? [];
    const d = design[role] ?? [];
    if (!a.length && !d.length) continue;
    if (a.length !== d.length) diffs.push({ role, prop: "count", app: a.length, design: d.length });
    for (let index = 0; index < Math.min(a.length, d.length); index++) {
      for (const prop of ["x", "width", "height", "gap"]) {
        if (a[index][prop] === null || d[index][prop] === null) continue;
        const delta = Math.abs(a[index][prop] - d[index][prop]);
        if (delta > threshold) diffs.push({ role, index, prop, app: a[index][prop], design: d[index][prop] });
        else if (delta > 0) small++;
      }
    }
  }
  return { diffs, small };
}

/** Most rows of one pair's table: GitHub caps a description at 65,536 characters, and a drifted frame can differ everywhere. The failure file keeps them all. */
export const MAX_TABLE_ROWS = 20;

/** Differences over 4px that cannot be fixed in the pull request that meets them, each naming its ticket. The key is `<app> <pair> <role> <prop>` (`web Today page-header x`); `*` for the pair is a gap every pair of the app shows. It may only shrink (MAX_MEASURE_EXEMPT): a concrete entry whose pair measures clean fails with "remove it". Fix the code, or have the artboard changed by a design ticket first: adding an entry needs the maintainer (`.github/` is a `high` floor). */
export const MEASURE_EXEMPT = {};
export const MAX_MEASURE_EXEMPT = 0;

/** Rounding allowance: measureBoxes rounds to 0.1, so a delta this much larger than main's is not worse. */
const ROUNDING = 0.5;
const deltaOf = (d) => Math.abs(d.app - d.design);
const sameDiff = (a, b) => a.role === b.role && a.prop === b.prop && a.index === b.index;
const nameOf = (d) => (d.index === undefined ? d.role : `${d.role} #${d.index + 1}`);

/** Classifies the differences of one pair against main's. `key` is "<app> <pair>" (`web Today`, `revenue /goals`), `now` and `before` are compareBoxes' answers for this pull request's app and main's app against the same artboard; `before` is undefined or null when main has no such pair, so every difference is new. `exempt` is MEASURE_EXEMPT. Each difference gets a `status`: "exempt" (with its `ticket`), "on-main" (main has it, as large or larger, or an improvement), "worse" (main's is smaller) or "new"; `main` is main's `app` value. `failures` holds one message per new or worse difference, plus one per concrete exempt entry of this pair that no longer shows. */
export function measureFailures(key, now, before, exempt, width) {
  const app = key.slice(0, key.indexOf(" "));
  const pair = key.slice(key.indexOf(" ") + 1);
  const diffs = now.diffs.map((d) => {
    const ticket = exempt[`${app} ${pair} ${d.role} ${d.prop}`] ?? exempt[`${app} * ${d.role} ${d.prop}`];
    if (ticket) return { ...d, status: "exempt", ticket };
    const was = before?.diffs.find((b) => sameDiff(b, d));
    if (!was) return { ...d, status: "new" };
    return { ...d, status: deltaOf(d) > deltaOf(was) + ROUNDING ? "worse" : "on-main", main: was.app };
  });
  const failures = diffs
    .filter((d) => d.status === "new" || d.status === "worse")
    .map((d) => `${key} ${width}: ${nameOf(d)} ${d.prop} app ${d.app} design ${d.design} (${d.status === "new" ? "new" : `main ${d.main}`})`);
  for (const entry of Object.keys(exempt)) {
    const [entryApp, entryPair, role, prop] = entry.split(" ");
    if (entryApp !== app || entryPair !== pair) continue;
    if (!now.diffs.some((d) => d.role === role && d.prop === prop)) failures.push(`${key} ${width}: ${role} ${prop} measures clean, remove "${entry}" from MEASURE_EXEMPT`);
  }
  return { diffs, small: now.small, failures };
}

/** Appends `messages` to the file the workflow reads after it has written the description (`$MEASURE_FAILURES`), and to stderr. A no-op for none; without the variable (a run by hand) they only go to stderr. */
export function reportMeasureFailures(messages, file = process.env.MEASURE_FAILURES) {
  if (!messages.length) return;
  for (const m of messages) console.error(`measure: ${m}`);
  if (file) appendFileSync(file, messages.map((m) => `${m}\n`).join(""));
}

/** The differences of a pair as one table row of `columns` cells, on the pair's own line. `measure` is measureFailures' answer (diffs with a status); "" without any. */
function measureRow({ diffs, small }, columns) {
  if (!diffs.length && !small) return "";
  const n = diffs.length;
  const status = (d) => (d.status === "exempt" ? `exempt (${d.ticket})` : d.status === "on-main" ? "on main" : (d.status ?? ""));
  const rows = diffs.slice(0, MAX_TABLE_ROWS).map((d) => `<tr><td>${nameOf(d)}</td><td>${d.prop}</td><td>${d.app}</td><td>${d.design}</td><td>${d.main ?? ""}</td><td>${status(d)}</td></tr>`).join("");
  const more = n > MAX_TABLE_ROWS ? `<p>${n - MAX_TABLE_ROWS} more in the check's log</p>` : "";
  const table = n ? `<table><tr><th>Element</th><th>Property</th><th>App</th><th>Design</th><th>Main</th><th>Status</th></tr>${rows}</table>${more}` : "";
  return `<tr><td colspan="${columns}"><details><summary>${n} difference${n === 1 ? "" : "s"} over 4px, ${small} smaller</summary>${table}</details></td></tr>`;
}

/** Draws a 2px red outline over each of `boxes` ({x, top, width, height}, viewport px). They are fixed and ignore pointer events, so they cannot change a measurement; call it after measuring and with the viewport as tall as the page. */
export async function outline(page, boxes) {
  await page.evaluate((list) => {
    for (const b of list) {
      const el = document.createElement("div");
      el.style.cssText = `position:fixed;left:${b.x}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;outline:2px solid red;pointer-events:none;z-index:2147483647`;
      document.body.append(el);
    }
  }, boxes);
}

/** One HTML table per heading with Before, After and Artboard side by side. `images` is { Mobile: [{ route, caption?, before?, after, design?, note?, measure? }] } with URLs. A column shows only when some row of the heading defines its field (`before`, `design`); `before: null` prints `note` (default "new screen"), `design: null` prints "no artboard". `caption` follows the route in the row above the images. `budget` is the most characters of one heading's table: rows that would pass it are left out and the table ends, on the same line, with "N more states not shown: Name, Name" (a row's caption follows its name). `measure` is measureFailures' answer and adds a collapsed table of the differences under the pair. One line per heading, so withScreenshots drops it whole on a re-run: the details stay on that line. */
export function pairsMarkdown(images, budget = Infinity) {
  return Object.fromEntries(
    Object.entries(images).map(([heading, rows]) => {
      if (!rows.length) return [heading, []];
      const columns = [
        ["before", "Before", rows.some((r) => r.before !== undefined)],
        ["after", "After", true],
        ["design", "Artboard", rows.some((r) => r.design !== undefined)],
      ].filter(([, , shown]) => shown);
      const cell = (row, field) => {
        const url = row[field];
        if (url) return `<td><img src="${url}" alt="${row.route} ${heading} ${field}"></td>`;
        return `<td>${field === "before" ? (row.note ?? "new screen") : "no artboard"}</td>`;
      };
      const rowHtml = (row) => `<tr><td colspan="${columns.length}"><code>${row.route}</code>${row.caption ? ` ${row.caption}` : ""}</td></tr><tr>${columns.map(([field]) => cell(row, field)).join("")}</tr>${row.measure ? measureRow(row.measure, columns.length) : ""}`;
      const head = `<table><tr>${columns.map(([, name]) => `<th>${name}</th>`).join("")}</tr>`;
      const rest = (left) => (left.length ? `<p>${left.length} more state${left.length === 1 ? "" : "s"} not shown: ${left.map((r) => (r.caption ? `${r.route} ${r.caption}` : r.route)).join(", ")}</p>` : "");
      let body = "";
      let shown = 0;
      // A row is added only while the table, closed with the note for the rows after it, stays inside the budget (the first always is).
      for (const row of rows) {
        const html = rowHtml(row);
        if (shown > 0 && head.length + body.length + html.length + "</table>".length + rest(rows.slice(shown + 1)).length > budget) break;
        body += html;
        shown++;
      }
      const note = rest(rows.slice(shown));
      return [heading, [`${head}${body}</table>${note}`]];
    }),
  );
}

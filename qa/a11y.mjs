// Accessibility QA of every page in ../_site (both languages), with the system Chrome.
//   npm run a11y          (after `python scripts/render_site.py`)
// 1. axe-core (WCAG 2.0-2.2 A/AA + best practices) in light and dark mode.
// 2. Keyboard: the first Tab reaches the skip link, which moves focus to the content; every
//    focusable element reached with Tab shows a visible focus indicator.
// 3. prefers-reduced-motion: no running animations and no smooth scrolling.
// Writes reports/a11y.json and exits 1 on any problem.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";
import { chromePath, pages, startServer } from "./server.mjs";

const require = createRequire(import.meta.url);
const AXE = require.resolve("axe-core/axe.min.js");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const MAX_TABS = 60;

async function axe(page) {
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(
    (tags) => window.axe.run(document, { runOnly: { type: "tag", values: tags } }),
    TAGS,
  );
  return result.violations.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
  }));
}

// Focus indicator of the active element: outline or box-shadow different from its unfocused look.
function focusState() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const s = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
  const shadow = s.boxShadow && s.boxShadow !== "none";
  return {
    label: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.innerText || el.getAttribute("aria-label") || el.getAttribute("href") || "").trim().slice(0, 40)}"`,
    visible: r.width > 0 && r.height > 0,
    indicator: outline || shadow,
  };
}

async function keyboard(page) {
  const problems = [];
  await page.keyboard.press("Tab");
  const first = await page.evaluate(() => {
    const el = document.activeElement;
    const href = el.getAttribute("href") || "";
    const url = new URL(href, location.href);
    return {
      cls: el.className || "",
      hash: url.hash,
      samePage: url.pathname === location.pathname,
    };
  });
  if (!/visually-hidden-focusable/.test(first.cls) || !first.hash || !first.samePage) {
    problems.push(`first Tab is not the skip link (${JSON.stringify(first)})`);
  } else {
    await page.keyboard.press("Enter");
    const moved = await page.evaluate((hash) => {
      const target = document.querySelector(hash);
      return location.hash === hash && target !== null && target.getBoundingClientRect().top < 200;
    }, first.hash);
    if (!moved) problems.push(`skip link did not move to ${first.hash}`);
  }
  await page.reload({ waitUntil: "networkidle0" });
  const seen = new Set();
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press("Tab");
    const state = await page.evaluate(focusState);
    if (!state) break;
    if (seen.has(state.label)) continue;
    seen.add(state.label);
    if (state.visible && !state.indicator) problems.push(`no visible focus on ${state.label}`);
  }
  return { problems, focusables: seen.size };
}

async function reducedMotion(page) {
  return page.evaluate(() => {
    const running = document.getAnimations().filter((a) => {
      const t = a.effect?.getTiming?.();
      return a.playState === "running" && t && Number(t.duration) > 1;
    });
    const smooth = getComputedStyle(document.documentElement).scrollBehavior === "smooth";
    return [
      ...running.map((a) => `animation running: ${a.animationName || a.constructor.name}`),
      ...(smooth ? ["smooth scrolling with reduced motion"] : []),
    ];
  });
}

const { server, origin, publicUrl } = await startServer();
// CI runners (GitHub sets CI) may block Chrome's sandbox; only the local site is loaded.
const browser = await puppeteer.launch({
  executablePath: chromePath(), headless: true, args: process.env.CI ? ["--no-sandbox"] : [],
});
const report = [];
let problems = 0;
try {
  for (const path of await pages(publicUrl)) {
    const entry = { path, axe: {}, keyboard: null, reducedMotion: null };
    for (const scheme of ["light", "dark"]) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1280, height: 800 });
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await page.goto(origin + path, { waitUntil: "networkidle0" });
      entry.axe[scheme] = await axe(page);
      problems += entry.axe[scheme].length;
      if (scheme === "light") {
        entry.keyboard = await keyboard(page);
        problems += entry.keyboard.problems.length;
        await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
        await page.reload({ waitUntil: "networkidle0" });
        entry.reducedMotion = await reducedMotion(page);
        problems += entry.reducedMotion.length;
      }
      await page.close();
    }
    const v = entry.axe.light.length + entry.axe.dark.length;
    const k = entry.keyboard.problems.length;
    console.log(
      `${path.padEnd(34)} axe ${v === 0 ? "OK" : v + " violation(s)"} · Tab ${entry.keyboard.focusables} ` +
        `focusables ${k === 0 ? "OK" : k + " problem(s)"} · motion ${entry.reducedMotion.length === 0 ? "OK" : "!"}`,
    );
    for (const s of ["light", "dark"]) {
      for (const x of entry.axe[s]) console.log(`   [${s}] ${x.impact} ${x.id}: ${x.help} → ${x.nodes.join(" | ")}`);
    }
    for (const p of [...entry.keyboard.problems, ...entry.reducedMotion]) console.log(`   ${p}`);
    report.push(entry);
  }
} finally {
  await browser.close();
  server.close();
}
await mkdir(new URL("./reports/", import.meta.url), { recursive: true });
await writeFile(new URL("./reports/a11y.json", import.meta.url), JSON.stringify(report, null, 2));
console.log(`${report.length} pages: ${problems === 0 ? "no problems" : problems + " problem(s)"}`);
process.exit(problems === 0 ? 0 : 1);

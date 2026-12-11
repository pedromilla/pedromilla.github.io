// Load time of the live demos listed on the built demos page (../_site/demos.html).
//   npm run demos
// Each Streamlit Community Cloud app is opened in a fresh tab: the first visit wakes it if it
// slept, then WARM_RUNS more visits give the warm load (median). Times run from navigation start
// to the app's first text and to its first chart (Plotly or pydeck) inside the app frame. The
// warm load to the first chart must be under 5 s (acceptance checklist). Writes
// reports/demos.json; exits 1 if a warm median is 5 s or more.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import { SITE, chromePath } from "./server.mjs";

const LIMIT_MS = 5000;
const WARM_RUNS = 3;
const TIMEOUT_MS = 180000;
const TEXT = "[data-testid=stMarkdownContainer], h1";
const CHART = ".js-plotly-plot, #deckgl-overlay, canvas.mapboxgl-canvas, canvas.maplibregl-canvas";

const html = await readFile(`${SITE}/demos.html`, "utf8");
const demos = [...new Set([...html.matchAll(/https:\/\/[a-z0-9-]+\.streamlit\.app\/?/g)].map((m) => m[0]))];

async function appFrame(page) {
  const frame = page.frames().find((f) => f.url().includes("/~/+/"));
  return frame ?? page.mainFrame();
}

async function visit(browser, url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 900 });
  const start = Date.now();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
  let woke = false;
  let text = null;
  while (Date.now() - start < TIMEOUT_MS) {
    // A sleeping app shows a button to wake it up.
    const wake = await page.$("button[data-testid='wakeup-button-owner'], button[data-testid='wakeup-button-viewer']");
    if (wake) {
      await wake.click();
      woke = true;
    }
    const frame = await appFrame(page);
    if (text === null && (await frame.$(TEXT).catch(() => null))) text = Date.now() - start;
    if (await frame.$(CHART).catch(() => null)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const ms = Date.now() - start;
  const ok = (await (await appFrame(page)).$(CHART).catch(() => null)) !== null;
  await page.close();
  return { ms: ok ? ms : null, text, woke };
}

const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });
const report = [];
let failed = false;
try {
  for (const url of demos) {
    const first = await visit(browser, url);
    const visits = [];
    for (let i = 0; i < WARM_RUNS; i++) visits.push(await visit(browser, url));
    const median = (key) => {
      const v = visits.map((x) => x[key]).filter((x) => x !== null).sort((a, b) => a - b);
      return v.length === WARM_RUNS ? v[Math.floor(WARM_RUNS / 2)] : null;
    };
    const runs = visits.map((x) => x.ms);
    const warm = { ms: median("ms"), text: median("text"), runs };
    const pass = warm.ms !== null && warm.ms < LIMIT_MS;
    failed ||= !pass;
    const s = (v) => (v.ms === null ? "no chart" : `${(v.ms / 1000).toFixed(1)} s`);
    const runList = runs.map((v) => (v === null ? "-" : (v / 1000).toFixed(1))).join(", ");
    console.log(
      `${url.padEnd(38)} first ${s(first)}${first.woke ? " (woke up)" : ""} · warm median: ` +
        `text ${s({ ms: warm.text })}, chart ${s(warm)} (${runList}) ${pass ? "OK" : "≥ 5 s"}`,
    );
    report.push({ url, first, warm, pass });
  }
} finally {
  await browser.close();
}
await mkdir(new URL("./reports/", import.meta.url), { recursive: true });
await writeFile(new URL("./reports/demos.json", import.meta.url), JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);

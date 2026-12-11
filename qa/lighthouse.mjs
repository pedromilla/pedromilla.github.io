// Lighthouse on representative pages of ../_site (mobile, the default and strictest profile).
//   npm run lighthouse    (after `python scripts/render_site.py`)
// Accessibility, best practices and SEO must reach 95; performance is reported only, because a
// local server has no compression or CDN like GitHub Pages. Writes reports/lighthouse.json and
// lists the audits that lose points. Exits 1 below the threshold.
import { mkdir, writeFile } from "node:fs/promises";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import { chromePath, startServer } from "./server.mjs";

const PAGES = [
  "/",
  "/proyectos/",
  "/proyectos/energylens.html",
  "/demos.html",
  "/cv/",
  "/en/",
  "/en/projects/fieldsignal.html",
];
const GATED = ["accessibility", "best-practices", "seo"];
const CATEGORIES = ["performance", ...GATED];
const THRESHOLD = 95;

const { server, origin } = await startServer();
const chrome = await chromeLauncher.launch({ chromePath: chromePath(), chromeFlags: ["--headless=new"] });
const report = [];
let failed = false;
try {
  for (const path of PAGES) {
    const { lhr } = await lighthouse(origin + path, {
      port: chrome.port, output: "json", logLevel: "error", onlyCategories: CATEGORIES,
    });
    const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round(lhr.categories[c].score * 100)]));
    const losing = [];
    for (const c of CATEGORIES) {
      for (const ref of lhr.categories[c].auditRefs) {
        const a = lhr.audits[ref.id];
        if (ref.weight > 0 && a.score !== null && a.score < 1) losing.push(`${c}: ${a.id} (${a.title})`);
      }
    }
    const low = GATED.filter((c) => scores[c] < THRESHOLD);
    failed ||= low.length > 0;
    console.log(`${path.padEnd(32)} ${CATEGORIES.map((c) => `${c} ${scores[c]}`).join(" · ")}${low.length ? "  ← below " + THRESHOLD : ""}`);
    for (const l of losing) console.log(`   ${l}`);
    report.push({ path, scores, losing });
  }
} finally {
  await chrome.kill();
  server.close();
}
await mkdir(new URL("./reports/", import.meta.url), { recursive: true });
await writeFile(new URL("./reports/lighthouse.json", import.meta.url), JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);

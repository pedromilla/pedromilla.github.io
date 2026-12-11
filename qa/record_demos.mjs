// Record the walkthrough of a local Streamlit demo as PNG frames plus a timeline, for make_gif.py.
//   node record_demos.mjs <app> <url> <out-dir>     app: partsplanner | fieldsignal | fleethealth | energylens
// Each scenario follows the «Using the demo» steps of the project's README and the alt text of its
// GIF: scroll to a section, open a tab, change a widget with the keyboard or by typing, and hold a
// frame. The app must already be running (for example from .claude/launch.json). Streamlit's top
// bar is hidden so the frames show only the app.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { chromePath } from "./server.mjs";

const VIEWPORT = { width: 1280, height: 800 };

const SCENARIOS = {
  partsplanner: [
    { hold: 2500 },
    { heading: "Clasificación de la demanda", hold: 3000 },
    { heading: "Pronóstico", hold: 3000 },
    { heading: "Política de inventario", hold: 1500 },
    { slider: "Fill rate objetivo", key: "ArrowRight", times: 5, each: 900 },
    { heading: "Stock simulado", hold: 1200 },
    { slider: "Simulación", key: "ArrowRight", times: 4, each: 900 },
  ],
  fieldsignal: [
    { hold: 2500 },
    { heading: "Qué revisar este mes", hold: 2500 },
    { heading: "Qué revisar este mes", tab: "Mapa de calor", hold: 3500 },
    { heading: "Buscar un vehículo", hold: 800 },
    { select: "Marca", option: "FORD" },
    { select: "Modelo", option: "F-150" },
    { select: "Año modelo", option: "2013" },
    { select: "Sistema", option: "POWER TRAIN" },
    { heading: "Buscar un vehículo", hold: 4500 },
    { heading: "Mapa de modos de falla", hold: 3000 },
    { heading: "¿Con cuánta anticipación?", hold: 3500 },
  ],
  fleethealth: [
    { hold: 2500 },
    { heading: "Qué camiones revisar", hold: 3500 },
    { heading: "Costos y capacidad del taller", hold: 1500 },
    { slider: "Costo de una falla en ruta", key: "ArrowRight", times: 4, each: 800 },
    { slider: "Capacidad del taller", key: "ArrowLeft", times: 2, each: 1200 },
    { heading: "Por qué este camión", hold: 3000 },
    { heading: "Vida del componente", hold: 3500 },
  ],
  energylens: [
    { hold: 2500 },
    { heading: "Dónde se gasta más", settle: 3000, hold: 3500 },
    { heading: "Por qué este viaje", hold: 3500 },
    { heading: "A quién capacitar", hold: 3000 },
    { heading: "Qué autos electrificar", hold: 1500 },
    { slider: "Autonomía del eléctrico", key: "ArrowRight", times: 5, each: 800 },
    { slider: "Gasolina", key: "ArrowRight", times: 5, each: 800 },
  ],
};

const HIDE_CHROME = `
  header[data-testid="stHeader"], [data-testid="stDecoration"], [data-testid="stToolbar"] {
    visibility: hidden !important;
  }
  .js-plotly-plot .modebar { display: none !important; }
`;

// Wait until Streamlit has finished the rerun and the charts have redrawn.
async function idle(page, settle = 800) {
  await new Promise((r) => setTimeout(r, 400));
  let quiet = 0;
  for (let i = 0; i < 150 && quiet < 3; i++) {
    const busy = await page.evaluate(() => {
      const status = document.querySelector('[data-testid="stStatusWidget"]');
      const running = status && /running/i.test(status.textContent ?? "");
      return Boolean(running || document.querySelector('[data-stale="true"], [data-testid="stSkeleton"]'));
    });
    quiet = busy ? 0 : quiet + 1;
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, settle));
}

// Scroll the main container so the first heading containing `text` sits near the top.
async function toHeading(page, text, offset = 0) {
  const found = await page.evaluate(
    (text, offset) => {
      const h = [...document.querySelectorAll("h1, h2, h3")].find((x) => x.textContent.includes(text));
      if (!h) return false;
      let box = h.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) {
        box = box.parentElement;
      }
      const scroller = box ?? document.scrollingElement;
      const top = h.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTop += top - 24 + offset;
      return true;
    },
    text,
    offset,
  );
  if (!found) throw new Error(`heading not found: ${text}`);
}

async function widget(page, label, kinds) {
  const handle = await page.evaluateHandle(
    (label, kinds) => {
      const labels = [...document.querySelectorAll('[data-testid="stWidgetLabel"]')];
      const hit = labels.find((l) => l.textContent.includes(label));
      return hit?.closest(kinds.map((k) => `[data-testid="${k}"]`).join(", ")) ?? null;
    },
    label,
    kinds,
  );
  const el = handle.asElement();
  if (!el) throw new Error(`widget not found: ${label}`);
  return el;
}

async function record(app, url, outDir) {
  const steps = SCENARIOS[app];
  if (!steps) throw new Error(`unknown app ${app}; use one of ${Object.keys(SCENARIOS).join(", ")}`);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const frames = [];
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: "networkidle2", timeout: 120000 });
    await page.addStyleTag({ content: HIDE_CHROME });
    await page.waitForSelector(".js-plotly-plot, #deckgl-overlay", { timeout: 120000 });
    await idle(page, 1500);
    const shot = async (ms) => {
      const file = `${String(frames.length).padStart(3, "0")}.png`;
      await page.screenshot({ path: join(outDir, file) });
      frames.push({ file, ms });
    };
    for (const step of steps) {
      if (step.heading) {
        await toHeading(page, step.heading, step.offset ?? 0);
        await idle(page, step.settle ?? 600);
      }
      if (step.tab) {
        const clicked = await page.evaluate((text) => {
          const tab = [...document.querySelectorAll('[role="tab"]')].find((x) => x.textContent.trim() === text);
          tab?.click();
          return Boolean(tab);
        }, step.tab);
        if (!clicked) throw new Error(`tab not found: ${step.tab}`);
        await idle(page, 1200);
      }
      if (step.select) {
        const el = await widget(page, step.select, ["stSelectbox"]);
        // Streamlit's selectbox is a react-aria combobox: type to filter, then click the exact option.
        const input = await el.$('input[role="combobox"], [data-baseweb="select"] input');
        await input.click({ clickCount: 3 });
        await page.keyboard.type(step.option, { delay: 30 });
        await page.waitForSelector('[role="option"]', { timeout: 10000 });
        const clicked = await page.evaluate((text) => {
          const opt = [...document.querySelectorAll('[role="option"]')].find(
            (o) => o.textContent.trim() === text,
          );
          opt?.click();
          return Boolean(opt);
        }, step.option);
        if (!clicked) throw new Error(`option not found: ${step.option}`);
        await idle(page);
      }
      if (step.slider) {
        const el = await widget(page, step.slider, ["stSlider", "stSelectSlider"]);
        // Streamlit's slider thumb is a react-aria range input (older versions: role="slider").
        const thumb = await el.$('input[type="range"], [role="slider"]');
        await thumb.focus();
        for (let i = 0; i < step.times; i++) {
          await page.keyboard.press(step.key);
          await idle(page, 500);
          await shot(step.each);
        }
      }
      if (step.hold) await shot(step.hold);
    }
  } finally {
    await browser.close();
  }
  await writeFile(join(outDir, "timeline.json"), JSON.stringify(frames, null, 2));
  console.log(`${app}: ${frames.length} frames, ${(frames.reduce((s, f) => s + f.ms, 0) / 1000).toFixed(1)} s → ${outDir}`);
}

const [app, url, outDir] = process.argv.slice(2);
if (!app || !url || !outDir) {
  console.error("usage: node record_demos.mjs <app> <url> <out-dir>");
  process.exit(2);
}
await record(app, url, outDir);

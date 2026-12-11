// Static server for the built site (../_site), used by the QA scripts.
// HTML and XML responses swap the public site URL for the local origin, so canonical, hreflang
// and og:image point at the pages under test, as they do in production. Text responses are
// gzipped when the client accepts it, as GitHub Pages does.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const SITE = resolve(fileURLToPath(new URL("../_site", import.meta.url)));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain",
  ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
  ".woff": "font/woff", ".pdf": "application/pdf", ".ico": "image/x-icon",
};

export async function siteUrl() {
  const config = await readFile(join(SITE, "..", "_quarto.yml"), "utf8");
  return config.match(/^\s*site-url:\s*"?([^"\s]+)"?/m)[1].replace(/\/$/, "");
}

export async function startServer(port = 0) {
  const publicUrl = await siteUrl();
  let origin = "";
  const server = createServer(async (req, res) => {
    try {
      let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
      let file = join(SITE, path);
      if (!file.startsWith(SITE)) throw new Error("outside site");
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const type = TYPES[extname(file)] ?? "application/octet-stream";
      let body = await readFile(file);
      if (type.startsWith("text/html") || type === "application/xml") {
        body = body.toString("utf8").replaceAll(publicUrl, origin);
      }
      const headers = { "Content-Type": type };
      const text = /^(text\/|application\/(json|xml)|image\/svg)/.test(type);
      if (text && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
        body = gzipSync(body);
        headers["Content-Encoding"] = "gzip";
      }
      res.writeHead(200, headers);
      res.end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not found");
    }
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  origin = `http://127.0.0.1:${server.address().port}`;
  return { server, origin, publicUrl };
}

// Every page of both languages, from the sitemap written by scripts/render_site.py.
export async function pages(publicUrl) {
  const xml = await readFile(join(SITE, "sitemap.xml"), "utf8");
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(publicUrl, ""));
}

export function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === "win32") return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  if (process.platform === "darwin") return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return "/usr/bin/google-chrome";
}

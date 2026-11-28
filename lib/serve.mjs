// Serves a reel maker from tools/<brand> on localhost while the robot uses it.
// The ports are the ones the sites' rank route allows (live rank works).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./util.mjs";

export const TOOL_PORTS = { tasbih: 5177, bhaktinamjap: 5179 };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".json": "application/json" };

export function serveTool(brand) {
  const root = path.join(ROOT, "tools", brand);
  if (!fs.existsSync(path.join(root, "index.html"))) throw new Error(`tools/${brand} missing: run node sync-tools.mjs`);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const file = path.join(root, url === "/" ? "index.html" : url);
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      fs.createReadStream(file).pipe(res);
    });
    server.on("error", reject);
    server.listen(TOOL_PORTS[brand], "127.0.0.1", () => resolve({ url: `http://localhost:${TOOL_PORTS[brand]}/`, close: () => server.close() }));
  });
}

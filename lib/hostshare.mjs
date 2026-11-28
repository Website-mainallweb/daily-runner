// A public HTTPS link to one reel video or cover on the website (<site>/m/),
// for Instagram's video_url / cover_url. The Cloudflare link from this PC (tunnel.mjs)
// broke on a phone hotspot for long BhaktiNamJap reels (2207077, cut downloads,
// 2026-11-19/20); from the website Instagram downloads fast and in one go.
// The file goes up in 2 MB chunks; a dropped chunk resumes where the server says it is.
// Same shape as shareFile(): { url, close, stats, size }.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { log, sleep } from "./util.mjs";

const CHUNK = 2 * 1048576;

export async function hostFile(cfg, file) {
  if (!cfg.remote?.url || !cfg.remote?.key) throw new Error("no remote site in config");
  const size = fs.statSync(file).size;
  const ext = path.extname(file).toLowerCase() === ".jpg" ? "jpg" : "mp4";
  const name = `${crypto.randomBytes(24).toString("hex")}.${ext}`;
  const api = (action, offset) => `${cfg.remote.url}/robot.php?action=${action}&name=${name}${offset != null ? `&offset=${offset}` : ""}`;
  const headers = { "x-robot-key": cfg.remote.key };
  const close = () => { fetch(api("media_del"), { method: "POST", headers, signal: AbortSignal.timeout(30000) }).catch(() => {}); };

  const fd = fs.openSync(file, "r");
  const t0 = Date.now();
  try {
    let offset = 0, fails = 0;
    while (offset < size) {
      const len = Math.min(CHUNK, size - offset), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, offset);
      try {
        const r = await fetch(api("media_put", offset), { method: "POST", headers: { ...headers, "content-type": "application/octet-stream" },
          body: buf, signal: AbortSignal.timeout(180000) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409 && typeof j.size === "number") { offset = j.size; continue; } // resume where the server is
        // old robot.php on the site / wrong key: no point retrying
        if ([400, 401, 403, 404].includes(r.status)) { fails = 99; throw new Error(`HTTP ${r.status} ${j.error || ""}`); }
        if (!r.ok || typeof j.size !== "number") throw new Error(`HTTP ${r.status} ${j.error || ""}`);
        offset = j.size; fails = 0;
      } catch (e) {
        if (++fails > 8) throw new Error(`website upload stopped at ${(offset / 1048576).toFixed(1)} MB: ${e.message}`);
        await sleep(5000 * fails);
        // ask the server how much it has (a 0-byte put at a wrong offset answers 409 + size)
      }
    }
  } catch (e) { close(); throw e; }
  finally { fs.closeSync(fd); }

  const url = `${cfg.remote.url}/m/${name}`;
  const h = await fetch(url, { method: "HEAD", headers: { "accept-encoding": "identity" }, signal: AbortSignal.timeout(30000) }).catch((e) => ({ ok: false, status: e.message }));
  const got = Number(h.headers?.get?.("content-length"));
  // Hostinger's CDN (hcdn) re-compresses JPEGs (still image/jpeg, smaller); videos pass untouched
  const fine = ext === "jpg" ? got > 0 && /image\/jpeg/.test(h.headers?.get?.("content-type") || "") : got === size;
  if (!h.ok || !fine) { close(); throw new Error(`website link check failed (${h.status}, ${got} of ${size} bytes)`); }
  log(`website: ${(size / 1048576).toFixed(1)} MB up in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  // Instagram's own download can't be counted here; served = size keeps linkUpload's check happy
  return { url, close, stats: { served: size, requests: 0, hosted: true }, size };
}

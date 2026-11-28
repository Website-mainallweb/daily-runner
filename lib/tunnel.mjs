// A temporary public HTTPS link to one local video (video_url) or cover image
// (cover_url), so Instagram can download it. Meta's direct upload (rupload) fails for reels over ~45 s from this
// app (2026-10-15), while video_url has no such limit.
// The file is served under a long random path; nothing else is reachable; the
// Cloudflare quick tunnel (bin/cloudflared, no account) is closed right after.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { ROOT, log, sleep } from "./util.mjs";

const EXE = path.join(ROOT, "bin", "cloudflared-windows-amd64.exe");

export async function shareFile(file) {
  if (!fs.existsSync(EXE)) throw new Error("bin/cloudflared-windows-amd64.exe missing");
  const size = fs.statSync(file).size;
  const stats = { served: 0, requests: 0 }; // bytes sent / requests from anyone who had the secret link
  const ext = path.extname(file).toLowerCase();
  const type = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "video/mp4";
  const secret = `/${crypto.randomBytes(18).toString("hex")}${ext || ".mp4"}`;
  const server = http.createServer((req, res) => {
    if (req.url !== secret || !/^(GET|HEAD)$/.test(req.method)) { res.writeHead(404); return res.end(); }
    stats.requests++;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    let start = 0, end = size - 1, code = 200;
    if (range) { start = range[1] ? Number(range[1]) : size - Number(range[2]); end = range[2] && range[1] ? Number(range[2]) : size - 1; code = 206; }
    res.writeHead(code, { "content-type": type, "content-length": end - start + 1, "accept-ranges": "bytes",
      ...(code === 206 ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file, { start, end }).on("data", (c) => { stats.served += c.length; }).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  const cf = spawn(EXE, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`], { windowsHide: true });
  let host = null, out = "";
  const onData = (d) => { out += d; const m = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(out); /* not api.trycloudflare.com from an error line */ if (m) host = m[0]; };
  cf.stdout.on("data", onData); cf.stderr.on("data", onData);
  const close = () => { try { cf.kill(); } catch { /* gone */ } server.close(); };
  try {
    for (let k = 0; k < 60 && !host; k++) await sleep(500);
    if (!host) throw new Error("cloudflared gave no link: " + out.split("\n").slice(-3).join(" "));
    const url = host + secret;
    // A brand-new name needs a few seconds to exist; asking too early makes Windows
    // cache "not found" for minutes, so wait first. A failed local check is only a
    // warning: Instagram fetches from its own servers and its status reports errors.
    await sleep(8000);
    for (let k = 0; k < 10; k++) {
      try { const r = await fetch(url, { method: "HEAD" }); if (r.ok) { log(`tunnel: ${host} ready`); return { url, close, stats, size }; } } catch { /* not yet */ }
      await sleep(2000);
    }
    log(`tunnel: ${host} not reachable from this PC yet, letting Instagram try`);
    return { url, close, stats, size };
  } catch (e) { close(); throw e; }
}

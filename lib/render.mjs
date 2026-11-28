// Makes a reel with a bundled reel maker, the same way a person would:
// set its options, press "Make video", keep the MP4.
// One Chrome profile per brand keeps the tool's own memory (day number, rank)
// from one day to the next.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
// async, so the heartbeat keeps running during x264 (a sync call froze it for minutes
// and the phone showed "PC offline" mid-job, 2026-11-20)
const execFileAsync = promisify(execFile);
import { ROOT, log, FFMPEG, CLOUD, STATE_DIR, readJson, writeJson } from "./util.mjs";

// FFmpeg (bin/ffmpeg.exe, BtbN build 8.1): the reel maker exports a near-lossless
// VP9 master and x264 turns it into the H.264 Instagram wants, far sharper than
// Chrome's own software H.264 here (~5 Mbps ceiling, 2026-10-15).
// (path in util.mjs)
const X264 = ["-c:v", "libx264", "-preset", "medium", "-crf", "15", "-profile:v", "high", "-level:v", "4.2",
  "-pix_fmt", "yuv420p", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0",
  "-x264-params", "vbv-maxrate=20000:vbv-bufsize=40000",
  // the PC's master already has AAC; on Linux it is Opus (see openTool)
  ...(process.platform === "win32" ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "128k", "-ar", "48000"]),
  "-movflags", "+faststart"];

// Where each tool keeps its settings (localStorage), see tools/<brand>/app.js.
const STORE_KEY = { tasbih: "reelmaker.v2", bhaktinamjap: "namjapreel.v1" };

export async function openTool(brand, toolUrl, { headless = true } = {}) {
  const ctx = await chromium.launchPersistentContext(path.join(ROOT, "profile", brand), {
    channel: "chrome", // installed Google Chrome: has the H.264/AAC encoders the tool needs
    headless,
    acceptDownloads: true,
    viewport: { width: 1280, height: 1000 },
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  // Chrome on Linux (GitHub) has no AAC encoder, so the reel makers would export a
  // silent master. There the sound is encoded as Opus instead (the muxer is told so
  // too) and FFmpeg turns it into the AAC 128 kbps Instagram wants (X264 below).
  if (process.platform !== "win32") await ctx.addInitScript(() => {
    if (typeof AudioEncoder === "undefined") return;
    const AE = AudioEncoder, check = AE.isConfigSupported.bind(AE);
    const isAac = (c) => c && /^mp4a/.test(c.codec || "");
    const opus = (c) => ({ ...c, codec: "opus", bitrate: 192000 });
    AE.isConfigSupported = async (c) => {
      const r = await check(c);
      if (r.supported || !isAac(c)) return r;
      return (await check(opus(c))).supported ? { supported: true, config: c } : r;
    };
    const configure = AE.prototype.configure;
    AE.prototype.configure = function (c) { return configure.call(this, isAac(c) ? opus(c) : c); };
    Object.defineProperty(window, "Mp4Muxer", {
      configurable: true,
      get() { return undefined; },
      set(lib) {
        const M = lib.Muxer;
        const wrapped = Object.assign({}, lib, {
          Muxer: function (o) { return new M(o && o.audio && o.audio.codec === "aac" ? { ...o, audio: { ...o.audio, codec: "opus" } } : o); },
        });
        Object.defineProperty(window, "Mp4Muxer", { value: wrapped, writable: true, configurable: true });
      },
    });
  });
  const page = ctx.pages()[0] || (await ctx.newPage());
  page.brand = brand;
  try {
    await page.goto(toolUrl, { waitUntil: "load", timeout: 120000 });
    await ready(page);
    if (CLOUD) await restoreToolMemory(page);
  } catch (e) { await ctx.close().catch(() => {}); throw e; } // free the profile for the next try
  return { ctx, page };
}

// On GitHub every run starts with an empty Chrome, so the tool's own memory (series
// day, rank, running total) is kept in state/tool-<brand>.json, which lib/cloud.mjs
// carries to and from the website.
const memFile = (brand) => path.join(STATE_DIR, `tool-${brand}.json`);
async function restoreToolMemory(page) {
  const saved = readJson(memFile(page.brand), null);
  if (!saved) return;
  await page.evaluate(({ key, saved }) => localStorage.setItem(key, JSON.stringify(saved)), { key: STORE_KEY[page.brand], saved });
  await page.reload({ waitUntil: "load" });
  await ready(page);
}
async function keepToolMemory(page) {
  const st = await page.evaluate((key) => localStorage.getItem(key), STORE_KEY[page.brand]).catch(() => null);
  if (st) writeJson(memFile(page.brand), JSON.parse(st));
}

async function ready(page) {
  await page.waitForFunction(() => {
    const b = document.getElementById("make");
    const s = document.getElementById("status");
    return b && !b.disabled && s && !/Loading/.test(s.textContent);
  }, null, { timeout: 120000 });
}

// settings: the tool's own option names (count, interval, theme, layout, music,
// naamAudio...), written into its saved settings before the page loads them.
export async function makeReel(page, { lang, dhikr, settings = {}, out }) {
  const langs = await page.$$eval("#lang option", (o) => o.map((x) => x.value));
  if (lang && langs.length && !langs.includes(lang)) throw new Error(`reel maker has no language "${lang}"`);
  const names = await page.$$eval("#dhikr option", (o) => o.map((x) => x.value));
  if (!names.includes(dhikr)) throw new Error(`reel maker has no name "${dhikr}" (has: ${names.join(", ")})`);

  const hq = fs.existsSync(FFMPEG);
  const want = { ...settings, dhikr, exportMaster: hq, ...(lang && langs.length ? { lang } : {}) };
  await page.evaluate(({ key, want }) => {
    let st = {};
    try { st = JSON.parse(localStorage.getItem(key) || "{}"); } catch { /* fresh */ }
    localStorage.setItem(key, JSON.stringify({ ...st, ...want }));
  }, { key: STORE_KEY[page.brand], want });
  await page.reload({ waitUntil: "load" });
  await ready(page);
  await page.waitForTimeout(1000); // first preview build

  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30 * 60 * 1000 }),
    page.click("#make"),
  ]);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (hq) {
    const master = out.replace(/.mp4$/, ".master.mp4");
    await dl.saveAs(master);
    const t0 = Date.now();
    try { await execFileAsync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-i", master, ...X264, out], { windowsHide: true, maxBuffer: 16 * 1048576 }); }
    catch (e) { throw new Error("x264 conversion failed: " + String(e.stderr || e.message).slice(0, 300)); }
    finally { if (!process.env.REEL_KEEP_MASTER) fs.rmSync(master, { force: true }); }
    log(`x264: ${path.basename(out)} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } else {
    await dl.saveAs(out);
  }
  // the tool finishes its own bookkeeping (rank/day carry-over) before the next one
  await page.waitForFunction(() => !document.getElementById("make").disabled, null, { timeout: 60000 });
  if (CLOUD) await keepToolMemory(page);
  const mb = (fs.statSync(out).size / 1048576).toFixed(1);
  log(`made ${path.basename(out)} (${mb} MB)`);
  return out;
}

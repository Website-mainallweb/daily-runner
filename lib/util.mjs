import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const STATE_DIR = path.join(ROOT, "state");
export const VIDEO_DIR = path.join(ROOT, "videos");
export const LOG_DIR = path.join(ROOT, "logs");
for (const d of [STATE_DIR, VIDEO_DIR, LOG_DIR]) fs.mkdirSync(d, { recursive: true });

// On GitHub the log is kept for the website (RUN_LOG, sent by run.mjs), never printed:
// a public repository's run pages are public.
export const RUN_LOG = [];
export function log(msg) {
  const line = `${new Date().toISOString()}  ${msg}`;
  if (process.env.GITHUB_ACTIONS) RUN_LOG.push(line); else console.log(line);
  fs.appendFileSync(path.join(LOG_DIR, `${line.slice(0, 7)}.log`), line + "\n");
}

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
export function writeJson(file, data) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export function loadConfig() {
  const file = path.join(ROOT, "config.json");
  if (!fs.existsSync(file)) throw new Error("config.json missing: copy config.example.json to config.json");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
export function saveConfig(cfg) { writeJson(path.join(ROOT, "config.json"), cfg); }

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// FFmpeg: bin/ffmpeg.exe on the Windows PC, the system one (apt) on GitHub's Linux runner.
export const FFMPEG = process.platform === "win32" ? path.join(ROOT, "bin", "ffmpeg.exe") : (process.env.FFMPEG || "/usr/bin/ffmpeg");
// Running on GitHub Actions: config and state live on the website (lib/cloud.mjs).
export const CLOUD = !!process.env.GITHUB_ACTIONS;

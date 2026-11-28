// Today's reels for every account, worked out from config.json.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { VIDEO_DIR, STATE_DIR, readJson, log } from "./util.mjs";

export const STATE_FILE = path.join(STATE_DIR, "posted.json");
export const LOCK = path.join(STATE_DIR, "run.lock");
export const readState = () => readJson(STATE_FILE, {});

// Lock shared by the robot tick and the panel's test videos (both use the same ports).
// It records who holds it and until when ({ pid, until }). A holder that has died, or
// that is still alive past its own deadline (stuck on a dead network socket after the
// PC slept, say), no longer blocks anyone: the next tick ends it and takes over.
// Before this, one stuck tick kept the robot "offline" until it was killed by hand.
// Created with flag "wx" (fails if the file exists), so two runs started in the same
// second (Task Scheduler at boot) can never both believe they hold it.
export function takeLock(holdMs = 2 * 3600e3) {
  if (createLock(holdMs)) return true;
  const cur = readLock();
  if (cur && pidAlive(cur.pid)) {
    if (Date.now() < cur.until) return false; // busy, and within its time
    // past its deadline: end it, but only if that pid really is one of our node scripts
    if (isRobotNode(cur.pid)) {
      try { process.kill(cur.pid); } catch { /* already gone */ }
      log(`lock: pid ${cur.pid} was past its deadline (${new Date(cur.until).toISOString()}); ended it`);
    }
  }
  fs.rmSync(LOCK, { force: true });
  return createLock(holdMs); // another run may have won the race meanwhile
}
// A long job (a reel for every account, a YouTube day) asks for more time. If the lock
// went missing while we run, take it back: without it every next tick starts too, tells
// the phone page the PC is idle ("The PC stopped before this one finished") and fights
// over the reel-maker port (EADDRINUSE 5177/5179).
export function extendLock(holdMs) {
  const cur = readLock();
  if (cur && cur.pid === process.pid) writeLock(holdMs);
  else if (!cur || !pidAlive(cur.pid)) {
    log(cur ? `lock: held by pid ${cur.pid}, which is gone; taking it back` : "lock: was missing while this run is busy; taking it back");
    writeLock(holdMs);
  }
}
function createLock(holdMs) {
  try { fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, until: Date.now() + holdMs }), { flag: "wx" }); return true; }
  catch (e) { if (e.code === "EEXIST") return false; throw e; }
}
export function dropLock() {
  const cur = readLock();
  if (!cur || cur.pid === process.pid) fs.rmSync(LOCK, { force: true });
}

function writeLock(holdMs) {
  fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, until: Date.now() + holdMs }));
}
function readLock() {
  if (!fs.existsSync(LOCK)) return null;
  const raw = fs.readFileSync(LOCK, "utf8").trim();
  try { const j = JSON.parse(raw); if (j && j.pid) return j; } catch { /* old format: just the pid */ }
  // the old plain-pid lock: held for 2 h from when it was written
  return { pid: Number(raw) || 0, until: fs.statSync(LOCK).mtimeMs + 2 * 3600e3 };
}
// Only ever end a process that is really one of ours: a pid from an old lock may by
// now belong to something else (Chrome, an editor).
function pidAlive(pid) {
  if (!pid || pid === process.pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
// the scripts that take this lock; a pid running anything else is someone else's
const ROBOT_SCRIPTS = /node(\.exe)?["\s].*\b(run|youtube-day|post-now|test-render|tool-settings)\.mjs\b/i;
function isRobotNode(pid) {
  // Get-WmiObject: Windows PowerShell's CIM module will not load on this PC; wmic as a spare
  const ask = [
    ["powershell", ["-NoProfile", "-Command", `(Get-WmiObject Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`]],
    ["wmic", ["process", "where", `processid=${Number(pid)}`, "get", "commandline"]],
  ];
  for (const [cmd, args] of ask) {
    try {
      const out = execFileSync(cmd, args, { encoding: "utf8", windowsHide: true, timeout: 15000, stdio: ["ignore", "pipe", "ignore"] });
      if (out.trim()) return ROBOT_SCRIPTS.test(out);
    } catch { /* try the next way */ }
  }
  return false; // cannot tell: never end it
}

export function buildJobs(cfg, now = new Date()) {
  const jobs = [];
  for (const acc of cfg.accounts || []) {
    (acc.reels || []).forEach((reel, i) => {
      if (!reel.name || !/^\d{1,2}:\d{2}$/.test(reel.time || "")) return;
      const tz = reel.timeZone || "Asia/Kolkata";
      const [h, m] = reel.time.split(":").map(Number);
      const due = zoned(tz, h, m, now);
      const day = dayIn(tz, now);
      jobs.push({
        acc, reel, i, due, day, tz,
        settings: { ...(acc.tool || {}), ...(reel.tool || {}) }, // the reel maker's own options
        caption: reel.caption ?? "",
        location: reel.location ?? "",
        key: `${acc.handle}|${i}|${day}`,
        video: path.join(VIDEO_DIR, day, `${acc.handle}-${i + 1}-${reel.name}.mp4`),
      });
    });
  }
  return jobs.sort((a, b) => a.due - b.due);
}

// hh:mm on today's date in that time zone, as a real moment
function zoned(tz, h, m, now) {
  const p = parts(now, tz);
  const wanted = Date.UTC(p.year, p.month - 1, p.day, h, m, 0);
  let t = wanted;
  for (let k = 0; k < 4; k++) {
    const q = parts(new Date(t), tz);
    t += wanted - Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second);
  }
  return new Date(t);
}
function dayIn(tz, d) {
  const p = parts(d, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
function parts(d, tz) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  return Object.fromEntries(f.formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
}

export function fmtIST(d) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

// One "tick": Task Scheduler runs it every 5 minutes (install-task.ps1).
// For every connected account and every reel of today: make the video ~90 minutes
// before its time with the bundled reel maker, post it when the time comes,
// remember it so it never goes out twice.
//   node run.mjs          normal
//   node run.mjs --dry    shows what it would do now, makes/posts nothing
//   node run.mjs --plan   today's full timetable
import fs from "node:fs";
import { loadConfig, saveConfig, writeJson, log, VIDEO_DIR, CLOUD, sleep, RUN_LOG } from "./lib/util.mjs";
import { pullAll, pushChanged, pushLog } from "./lib/cloud.mjs";
import { uploadShort } from "./lib/youtube.mjs";
import { titleFor, tagsFor, BRANDS as YT_BRANDS } from "./lib/ytplan.mjs";
import { buildJobs, readState, STATE_FILE, takeLock, dropLock, extendLock, fmtIST } from "./lib/jobs.mjs";
import { serveTool } from "./lib/serve.mjs";
import { openTool, makeReel } from "./lib/render.mjs";
import { publishReel, findLocation } from "./lib/instagram.mjs";
import { pollRemote, peekWork } from "./lib/remote.mjs";
import { execFile } from "node:child_process";
import { refreshAccounts } from "./lib/connect.mjs";
import path from "node:path";
import { STATE_DIR } from "./lib/util.mjs";

const DRY = process.argv.includes("--dry");
// On GitHub (lib/cloud.mjs): --timed = the timetable run (cron), --phone = the phone-button run.
const PHONE_ONLY = process.argv.includes("--phone");
const PLAN = process.argv.includes("--plan");
// start making the video this long before post time. On GitHub a run waits for its
// reels and posts them itself, so it only takes the ones coming up soon.
const MAKE_AHEAD_MIN = CLOUD ? 30 : 90; // GitHub: the website's cron starts a run 30 min ahead
const CLOUD_RUN_MS = 5.5 * 3600e3; // GitHub ends a job at 6 h
const LATE_LIMIT_MIN = 60;   // later than this (PC was off): skip that reel for today
const MAX_TRIES = 3;

const write = !DRY && !PLAN;
// A plain tick (heartbeat, nothing to do) is over in seconds; give it 3 minutes. A
// job asks for more (allowLonger). Past its deadline the tick ends itself, and if it
// is too stuck even for that, the next tick ends it (takeLock).
const TICK_MS = 3 * 60000;
if (write && !takeLock(TICK_MS)) process.exit(0); // the last tick is still busy
let watchdog = null;
let deadline = 0;
// every 30 s: make sure the lock file is still ours (takes it back if it went missing)
if (write) setInterval(() => extendLock(Math.max(60000, deadline - Date.now())), 30000).unref();
function allowLonger(ms) {
  if (!write) return;
  deadline = Date.now() + ms;
  extendLock(ms);
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    log(`watchdog: this run passed its ${Math.round(ms / 60000)} min limit; ending it so the next tick can start`);
    dropLock();
    process.exit(1);
  }, ms);
  watchdog.unref();
}
allowLonger(TICK_MS);
// GitHub: the log goes to the website every minute and at the end (lib/cloud.mjs pushLog)
const flushLog = () => pushLog(RUN_LOG.splice(0)).catch(() => {});
if (CLOUD) setInterval(flushLog, 60000).unref();
main().catch((e) => { log(`FATAL ${e.stack || e}`); process.exitCode = 1; }).finally(async () => {
  if (CLOUD) await flushLog();
  if (write) dropLock();
  // a Chrome left open by a failed step must not keep this run alive: Task Scheduler would refuse every next run
  setTimeout(() => process.exit(), 5000).unref();
});

async function main() {
  if (CLOUD) await pullAll();
  if (CLOUD && PHONE_ONLY) return phoneRun();
  const cfg = loadConfig();
  if (CLOUD) {
    allowLonger(CLOUD_RUN_MS);
    // the phone page shows the robot as working while this run waits for its reels
    const beat = () => pollRemote(cfg, locationIdFor, () => {}, { heartbeatOnly: true });
    await beat();
    setInterval(beat, 120000).unref();
  }
  const started = Date.now();
  for (;;) {
    const next = await timedPass(cfg);
    if (CLOUD) await pushChanged();
    // GitHub: stay for reels made in this run but not due yet (their video is only here)
    if (!CLOUD || DRY || PLAN || next == null || Date.now() - started > CLOUD_RUN_MS - 30 * 60000) break;
    const wait = Math.max(5000, Math.min(next - Date.now(), 10 * 60000, started + CLOUD_RUN_MS - 30 * 60000 - Date.now()));
    log(`cloud: next step at ${fmtIST(new Date(next))} IST; waiting ${Math.round(wait / 1000)} s`);
    await waitWatchingPhone(cfg, wait);
  }
}

// GitHub, phone buttons: take jobs from robot.php until there are none.
async function phoneRun() {
  allowLonger(CLOUD_RUN_MS);
  for (let k = 0; k < 20; k++) {
    const cfg = loadConfig();
    const had = await pollRemote(cfg, locationIdFor, onJob);
    await pushChanged();
    if (!had) break;
  }
}

// One look at the timetable: makes what is coming up, posts what is due.
// Returns the time of the next reel this run has made but not posted (or null).
async function timedPass(cfg) {
  const state = readState();
  const now = new Date();
  const connected = (h) => !!cfg.facebook?.igAccounts?.[h];
  const jobs = buildJobs(cfg, now);

  if (PLAN) {
    for (const j of jobs)
      console.log(`${fmtIST(j.due)} IST  @${j.acc.handle.padEnd(20)} reel ${j.i + 1}  ${j.reel.name.padEnd(16)} ${(j.location || "-").padEnd(30)} ${j.acc.enabled === false ? "PAUSED" : !connected(j.acc.handle) ? "NOT CONNECTED" : state[j.key]?.status || ""}`);
    return;
  }

  // newly linked Instagram accounts, at most every 30 minutes
  const stamp = path.join(STATE_DIR, "accounts-checked");
  if (write && (!fs.existsSync(stamp) || Date.now() - fs.statSync(stamp).mtimeMs > 30 * 60000)) {
    fs.writeFileSync(stamp, new Date().toISOString());
    await refreshAccounts(cfg).catch((e) => log(`account refresh: ${e.message}`));
  }

  // Timed posting can be switched off (cfg.autoSchedule: false); the phone buttons then decide.
  if (cfg.autoSchedule === false) {
    if (DRY) console.log("timed posting is off; reels go out from the phone buttons");
    else if (!CLOUD) await pollRemote(cfg, locationIdFor, onJob);
    return null;
  }

  const byBrand = {};
  let upcoming = Infinity; // the next reel not yet in the making window
  for (const j of jobs) {
    // cfg.timedReels: how many of each account's reels go out by the clock ({ tasbih: 3 }); the rest are phone-only
    if (j.acc.enabled === false || j.i >= (cfg.timedReels?.[j.acc.brand] ?? 99) || !connected(j.acc.handle)) continue;
    const s = state[j.key];
    if (s && (s.status === "posted" || s.status === "missed" || (s.status === "failed" && s.tries >= MAX_TRIES))) continue;
    const mins = (now - j.due) / 60000;
    if (mins < -MAKE_AHEAD_MIN) { upcoming = Math.min(upcoming, j.due.getTime()); continue; }
    if (mins > LATE_LIMIT_MIN) {
      if (write) { state[j.key] = { status: "missed", at: now.toISOString() }; log(`missed @${j.acc.handle} reel ${j.i + 1} (was due ${fmtIST(j.due)} IST)`); }
      continue;
    }
    (byBrand[j.acc.brand] ||= []).push(j);
  }
  if (DRY) {
    for (const list of Object.values(byBrand)) for (const j of list)
      console.log(`${fs.existsSync(j.video) ? "video ready" : "would make "}  ${j.due <= now ? "→ would POST" : "(post later)"}  @${j.acc.handle} reel ${j.i + 1} ${j.reel.name} at ${fmtIST(j.due)} IST`);
    if (!Object.keys(byBrand).length) console.log("nothing to do right now");
    return null;
  }

  if (!CLOUD && Object.keys(byBrand).length) allowLonger(3 * 3600e3);
  for (const [brand, list] of Object.entries(byBrand)) {
    // 1) make the missing videos for this brand in one Chrome session
    const toMake = list.filter((j) => !fs.existsSync(j.video));
    if (toMake.length) {
      const server = await serveTool(brand);
      const { ctx, page } = await openTool(brand, server.url);
      try {
        for (const j of toMake) {
          try {
            await makeReel(page, { lang: j.acc.lang, dhikr: j.reel.name, settings: j.settings, out: j.video });
            await youtubeToo(cfg, state, j);
          }
          catch (e) { fail(state, j, `make: ${e.message}`); }
          writeJson(STATE_FILE, state);
        }
      } finally { await ctx.close(); server.close(); }
    }
    // 2) post the ones whose time has come
    for (const j of list) {
      if (new Date() < j.due || !fs.existsSync(j.video)) continue;
      const ig = cfg.facebook.igAccounts[j.acc.handle];
      try {
        const locationId = await locationIdFor(cfg, j.location, ig.pageToken);
        const r = await publishReel({ igUserId: ig.igUserId, token: cfg.facebook.userToken || ig.pageToken, file: j.video, caption: j.caption, locationId });
        state[j.key] = { status: "posted", at: new Date().toISOString(), mediaId: r.mediaId, permalink: r.permalink, location: locationId ? j.location : "" };
        log(`POSTED @${j.acc.handle} reel ${j.i + 1} ${j.reel.name} ${r.permalink}${locationId ? "" : " (no location tag)"}`);
      } catch (e) { fail(state, j, `post: ${e.message}`); }
      writeJson(STATE_FILE, state);
      if (CLOUD) await pushChanged(["posted.json", "config.json"]);
    }
  }
  writeJson(STATE_FILE, state);
  if (!CLOUD) { await pollRemote(cfg, locationIdFor, onJob); cleanOldVideos(); }
  // the next reel made here that still waits for its time
  const waiting = Object.values(byBrand).flat()
    .filter((j) => fs.existsSync(j.video) && state[j.key]?.status !== "posted" && !(state[j.key]?.tries >= MAX_TRIES))
    .map((j) => j.due.getTime());
  if (waiting.length) return Math.min(...waiting);
  // Nothing made here is waiting: the run ends. The website's cron (data/tick.php)
  // starts the next one when the next reel is 30 minutes away, so nothing sits on
  // GitHub between reels.
  return null;
}

// Tasbih: one of each account's three daily reels also goes to the YouTube channel,
// at the same time it goes out on Instagram. Which one turns daily (1-2-3), shifted
// by language, so the channel gets all three names every day. BhaktiNamJap: not on YouTube.
const YT_EPOCH = Date.UTC(2026, 9, 16);
async function youtubeToo(cfg, state, j) {
  if (j.acc.brand !== "tasbih" || !cfg.youtube?.channels?.tasbih?.refreshToken || cfg.youtube?.timed === false) return;
  const li = YT_BRANDS.tasbih.langs.indexOf(j.acc.lang);
  const [Y, M, D] = j.day.split("-").map(Number);
  const dayNo = Math.round((Date.UTC(Y, M - 1, D) - YT_EPOCH) / 86400000);
  if (li < 0 || j.i !== (((dayNo + li) % 3) + 3) % 3) return;
  const key = `yt|${j.key}`;
  if (state[key]?.url) return;
  try {
    const soon = j.due.getTime() < Date.now() + 10 * 60000;
    const r = await uploadShort(cfg, "tasbih", {
      file: j.video,
      title: titleFor("tasbih", j.reel.name, j.acc.lang, j.settings.count),
      description: (cfg.youtube.channels.tasbih.descriptions?.[j.acc.lang] ?? j.caption ?? "").trim(),
      tags: tagsFor("tasbih", j.reel.name, j.acc.lang),
      publishAt: soon ? null : j.due, lang: j.acc.lang, location: j.location || undefined,
    });
    state[key] = { url: r.url, at: j.due.toISOString() };
    log(`YouTube (timed) @${j.acc.handle} reel ${j.i + 1} → ${r.url}`);
  } catch (e) { log(`YouTube (timed) @${j.acc.handle} reel ${j.i + 1} failed: ${e.message}`); }
  writeJson(STATE_FILE, state);
}

// How long a phone job may take: a whole YouTube day renders up to 11 videos.
function onJob(job) {
  allowLonger(job.kind === "youtube" ? 4 * 3600e3 : 2 * 3600e3);
}

async function locationIdFor(cfg, name, token) {
  if (!name) return null;
  cfg.locationIds ||= {};
  if (name in cfg.locationIds) return cfg.locationIds[name] || null;
  const hit = await findLocation(name, token);
  if (hit === undefined) return null; // search failed: try again next time
  // re-read before saving: the panel may have changed config.json meanwhile
  const fresh = loadConfig();
  fresh.locationIds = { ...(fresh.locationIds || {}), [name]: hit ? hit.id : "" };
  saveConfig(fresh);
  if (hit) log(`location "${name}" → ${hit.name} (${hit.id})`);
  return hit ? hit.id : null;
}

function fail(state, j, msg) {
  const tries = (state[j.key]?.tries || 0) + 1;
  state[j.key] = { status: "failed", tries, error: msg, at: new Date().toISOString() };
  log(`FAILED (${tries}/${MAX_TRIES}) @${j.acc.handle} reel ${j.i + 1} ${j.reel.name}: ${msg}`);
}

function cleanOldVideos() {
  const cutoff = Date.now() - 7 * 86400e3;
  for (const d of fs.readdirSync(VIDEO_DIR)) {
    const p = `${VIDEO_DIR}/${d}`;
    if (d !== "test" && fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { recursive: true, force: true });
  }
}

// While a GitHub timed run waits, it looks for phone button presses every minute and
// starts the phone workflow for them (GitHub's own 5-minute timer is not reliable).
let lastKick = 0;
async function waitWatchingPhone(cfg, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await sleep(Math.min(60000, end - Date.now()));
    if (!process.env.GITHUB_REPOSITORY || Date.now() - lastKick < 4 * 60000) continue;
    const work = await peekWork(cfg).catch(() => false);
    if (!work) continue;
    lastKick = Date.now();
    execFile("gh", ["workflow", "run", "check.yml", "-R", process.env.GITHUB_REPOSITORY], (e) =>
      log(e ? `cloud: could not start the phone run: ${e.message}` : "cloud: phone button pressed; phone run started"));
  }
}

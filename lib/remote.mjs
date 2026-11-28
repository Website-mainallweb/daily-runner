// Phone buttons → this PC. The phone page on the website queues "post reel N
// for brand X"; every tick the robot asks robot.php for the next job (with its secret key),
// makes that reel for every connected account of the brand and publishes it, reporting
// each account back so the phone shows progress and links.
import fs from "node:fs";
import path from "node:path";
import { log, VIDEO_DIR, loadConfig } from "./util.mjs";
import { buildJobs } from "./jobs.mjs";
import { serveTool } from "./serve.mjs";
import { openTool, makeReel } from "./render.mjs";
import { publishReel } from "./instagram.mjs";
import { codeToUserToken, linkAccounts } from "./connect.mjs";
import { runYouTubeDay } from "./ytday.mjs";
import { scheduleSummary } from "./ytplan.mjs";

async function call(cfg, action, body) {
  const r = await fetch(`${cfg.remote.url}/robot.php?action=${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-robot-key": cfg.remote.key },
    body: JSON.stringify(body || {}),
    // a dead connection (just after waking from sleep) must fail, not hang the tick
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`robot.php ${action}: HTTP ${r.status}`);
  return r.json();
}

// Accounts a button press posts to: connected, active, and not marked manual-only.
export function targets(cfg, brand) {
  const manual = new Set(cfg.manualOnly || []);
  return (cfg.accounts || []).filter((a) => a.brand === brand && a.enabled !== false
    && cfg.facebook?.igAccounts?.[a.handle] && !manual.has(a.handle));
}

export function heartbeatBody(cfg, busy) {
  let youtube = null; // what is already scheduled on each channel, today … 7 days ahead
  try { youtube = scheduleSummary(cfg); } catch (e) { log(`youtube summary: ${e.message}`); }
  return { busy, youtube, accounts: { tasbih: targets(cfg, "tasbih").map((a) => a.handle), bhaktinamjap: targets(cfg, "bhaktinamjap").map((a) => a.handle) } };
}

// "Connect Instagram" on the website: Facebook's one-time code arrives with
// "next"; the PC (which holds the App Secret) turns it into the robot's login.
async function finishConnect(cfg, c) {
  try {
    const { found, noIg } = await linkAccounts(await codeToUserToken(c.code, c.redirect));
    cfg.facebook = loadConfig().facebook; // a job in progress publishes with the new login
    await call(cfg, "connect_done", { found, noIg });
  } catch (e) {
    log(`connect from the site failed: ${e.message}`);
    await call(cfg, "connect_done", { error: e.message }).catch(() => {});
  }
}

// Returns true when it handled a job (the GitHub phone run then asks again).
// heartbeatOnly: just tell the phone page the robot is at work (a GitHub timed run;
// "busy" also keeps robot.php from handing it a job or calling running jobs interrupted).
export async function pollRemote(cfg, locationIdFor, onJob = () => {}, { heartbeatOnly = false } = {}) {
  if (!cfg.remote?.url || !cfg.remote?.key) return false;
  let job;
  try {
    const r = await call(cfg, "next", heartbeatBody(cfg, heartbeatOnly));
    if (r.connect) await finishConnect(cfg, r.connect);
    job = r.job;
  } catch (e) { log(`remote: ${e.message}`); return false; }
  if (!job || heartbeatOnly) return false;
  onJob(job); // a real job: the tick may now run for as long as the job needs
  // state/cancel.json: job ids to drop without making anything (node queue.mjs cancel <id>)
  let cancel = [];
  try { cancel = JSON.parse(fs.readFileSync(path.join("state", "cancel.json"), "utf8")); } catch {}
  if (cancel.includes(job.id)) {
    log(`remote: job ${job.id} — ${job.brand} reel ${job.reel} cancelled`);
    await call(cfg, "update", { id: job.id, done: true, jobStatus: "cancelled" }).catch((e) => log(`remote update: ${e.message}`));
    return true;
  }
  log(`remote: job ${job.id} — ${job.brand} ${job.kind === "youtube" ? "YouTube day" : `reel ${job.reel}`}`);

  // keep the phone's "PC online" light on during long renders
  const beat = setInterval(() => call(cfg, "next", heartbeatBody(cfg, true))
    .then((r) => r.connect && finishConnect(cfg, r.connect)).catch(() => {}), 60000);
  const update = (b) => call(cfg, "update", { id: job.id, ...b }).catch((e) => log(`remote update: ${e.message}`));
  // the phone can cancel a line until its upload/publishing starts
  const cancelledLine = async (key) => {
    const now = await call(cfg, "job", { id: job.id }).then((r) => r.job).catch(() => null);
    return now?.accounts?.[key]?.status === "cancelled";
  };

  // "YouTube — schedule today": the whole day in one job, one line per short.
  if (job.kind === "youtube") {
    try {
      const r = await runYouTubeDay(cfg, job.brand, { date: job.date || null, update, cancelled: cancelledLine });
      if (!r.scheduled && !r.failed) await update({ account: `nothing to do (${r.already} already up, ${r.past} past)`, status: "skipped" });
      await update({ done: true, jobStatus: r.failed === 0 ? "done" : r.scheduled === 0 ? "failed" : "partly" });
      log(`remote: job ${job.id} finished — ${r.scheduled} scheduled, ${r.failed} failed`);
    } catch (e) {
      log(`remote: YouTube day failed — ${e.message}`);
      await update({ done: true, jobStatus: "failed" });
    } finally { clearInterval(beat); }
    return true;
  }

  // a job for some accounts only (per-account buttons, retries) names them in job.only
  const accounts = targets(cfg, job.brand).filter((a) => !job.only || job.only.includes(a.handle));
  for (const h of job.only || []) if (!accounts.some((a) => a.handle === h)) await update({ account: h, status: "failed", error: "not connected on the PC" });
  await update({ init: accounts.map((a) => a.handle) });
  const cancelled = cancelledLine; // the phone can cancel an account until its publishing starts
  const all = buildJobs(cfg);
  let ok = 0, failed = 0;
  let server = null, tool = null;
  try {
    for (const acc of accounts) {
      const j = all.find((x) => x.acc.handle === acc.handle && x.i === job.reel - 1);
      if (await cancelled(acc.handle)) { log(`remote: @${acc.handle} cancelled from the phone`); continue; }
      if (!j) { await update({ account: acc.handle, status: "skipped", error: `no reel ${job.reel} set up for this account` }); continue; }
      try {
        await update({ account: acc.handle, status: "making video" });
        const video = path.join(VIDEO_DIR, j.day, `${acc.handle}-${job.reel}-${j.reel.name}-now-${job.id}.mp4`);
        if (!fs.existsSync(video)) {
          // a PC that was just switched on can be slow to open Chrome: keep the one server, try the tool twice
          if (!server) server = await serveTool(job.brand);
          if (!tool) tool = await openTool(job.brand, server.url).catch(() => openTool(job.brand, server.url));
          await makeReel(tool.page, { lang: acc.lang, dhikr: j.reel.name, settings: j.settings, out: video });
        }
        if (await cancelled(acc.handle)) { log(`remote: @${acc.handle} cancelled from the phone (video kept: ${path.basename(video)})`); continue; }
        await update({ account: acc.handle, status: "publishing" });
        const ig = cfg.facebook.igAccounts[acc.handle];
        const locationId = await locationIdFor(cfg, j.location, ig.pageToken);
        const r = await publishReel({ igUserId: ig.igUserId, token: cfg.facebook.userToken || ig.pageToken, file: video, caption: j.caption, locationId });
        log(`POSTED (phone) @${acc.handle} reel ${job.reel} ${j.reel.name} ${r.permalink}${locationId ? "" : " (no location tag)"}`);
        await update({ account: acc.handle, status: "published", link: r.permalink });
        ok++;
      } catch (e) {
        failed++;
        log(`FAILED (phone) @${acc.handle} reel ${job.reel}: ${e.message}`);
        await update({ account: acc.handle, status: "failed", error: e.message });
      }
    }
  } finally {
    clearInterval(beat);
    if (tool) await tool.ctx.close().catch(() => {});
    if (server) server.close();
  }
  await update({ done: true, jobStatus: failed === 0 ? "done" : ok === 0 ? "failed" : "partly" });
  log(`remote: job ${job.id} finished — ${ok} published, ${failed} failed`);
  return true;
}

// GitHub: has a phone button been pressed (or a Facebook connect come in)? Asks
// without taking anything; the phone workflow then does the work on its own runner.
export async function peekWork(cfg) {
  const r = await call(cfg, "next", { ...heartbeatBody(cfg, false), peek: true });
  return !!r.work;
}

// One press: make a chosen day's shorts and hand them to YouTube with the time
// each should go live. The PC can be switched off as soon as this ends —
// YouTube publishes them itself.
//
// Slots whose time has already gone by (today) are skipped, and so are slots
// already on YouTube, so pressing the same day twice only fills the gaps.
import fs from "node:fs";
import path from "node:path";
import { log, VIDEO_DIR } from "./util.mjs";
import { serveTool } from "./serve.mjs";
import { openTool, makeReel } from "./render.mjs";
import { planDay, markScheduled } from "./ytplan.mjs";
import { uploadShort, channelCfg } from "./youtube.mjs";

export const slotKey = (s) => `${s.n} · ${s.lang ? s.lang + " · " : ""}${s.name} · ${s.theme}`;

// update(): optional progress reporter, same shape the Instagram jobs use
//   update({ init: [...keys] }), update({ account: key, status, link, error })
// only: slot numbers (1-based) to do instead of the whole day (a trial run)
export async function runYouTubeDay(cfg, brand, { date = null, update = async () => {}, cancelled = async () => false, only = null } = {}) {
  channelCfg(cfg, brand); // fails early and clearly if the channel is not connected

  const { slots: all, day } = planDay(cfg, brand, date);
  const wanted = only ? all.filter((s) => only.includes(s.n)) : all;
  const past = wanted.filter((s) => s.past && !s.done);
  const already = wanted.filter((s) => s.done);
  const todo = wanted.filter((s) => !s.past && !s.done);

  log(`YouTube ${brand} ${day}: ${todo.length} to schedule, ${already.length} already up, ${past.length} past`);
  await update({ init: todo.map(slotKey) });
  if (!todo.length) return { day, scheduled: 0, failed: 0, already: already.length, past: past.length };

  let server = null, tool = null, ok = 0, failed = 0;
  try {
    for (const s of todo) {
      const key = slotKey(s);
      if (await cancelled(key)) { log(`YouTube ${brand}: ${key} cancelled`); continue; }
      const video = path.join(VIDEO_DIR, day, `yt-${brand}-${s.n}-${s.lang || "x"}-${s.name}-${s.theme}.mp4`);
      try {
        await update({ account: key, status: "making video" });
        if (!fs.existsSync(video)) {
          if (!server) server = await serveTool(brand);
          if (!tool) tool = await openTool(brand, server.url).catch(() => openTool(brand, server.url));
          await makeReel(tool.page, { lang: s.lang, dhikr: s.name, settings: s.settings, out: video });
        }
        if (await cancelled(key)) { log(`YouTube ${brand}: ${key} cancelled (video kept)`); continue; }
        // a long render can eat into the slot: never hand YouTube a time already gone
        if (s.at.getTime() < Date.now() + 5 * 60000) throw new Error("its time went by while the video was being made");
        await update({ account: key, status: "uploading" });
        const r = await uploadShort(cfg, brand, {
          file: video, title: s.title, description: s.description, tags: s.tags,
          publishAt: s.at, lang: s.lang || undefined, location: s.location || undefined,
        });
        markScheduled(brand, day, s.n, { at: s.at.toISOString(), name: s.name, lang: s.lang || null, theme: s.theme, url: r.url, videoId: r.videoId });
        await update({ account: key, status: "scheduled", link: r.url });
        log(`YouTube ${brand}: ${key} → ${r.url} at ${s.at.toISOString()}`);
        ok++;
      } catch (e) {
        failed++;
        log(`YouTube ${brand} FAILED ${key}: ${e.message}`);
        await update({ account: key, status: "failed", error: e.message });
      }
    }
  } finally {
    if (tool) await tool.ctx.close().catch(() => {});
    if (server) server.close();
  }
  log(`YouTube ${brand} ${day}: ${ok} scheduled, ${failed} failed`);
  return { day, scheduled: ok, failed, already: already.length, past: past.length };
}

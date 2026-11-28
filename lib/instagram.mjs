// Instagram Graph API (Facebook Login for Business): the reel goes up straight from
// the local file (resumable upload), with caption and location, no web hosting needed.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, log, sleep, loadConfig, FFMPEG } from "./util.mjs";
import { shareFile } from "./tunnel.mjs";
import { hostFile } from "./hostshare.mjs";

// A public link to a local file: the website first (steady), the Cloudflare link from
// this PC if the website upload fails.
async function share(file) {
  try { return await hostFile(loadConfig(), file); }
  catch (e) { log(`website link failed (${e.message}); using the Cloudflare link`); return shareFile(file); }
}

export const API = "v23.0";
const GRAPH = `https://graph.facebook.com/${API}`;

export async function graph(method, pathAndQuery, token, body) {
  const url = new URL(`${GRAPH}/${pathAndQuery}`);
  if (method === "GET") url.searchParams.set("access_token", token);
  const res = await fetch(url, {
    method,
    headers: method === "GET" ? {} : { "content-type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify({ ...body, access_token: token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    throw new Error(`Graph ${method} ${pathAndQuery.split("?")[0]}: ${e.message || res.status} (code ${e.code}/${e.error_subcode || "-"})`);
  }
  return data;
}

// Finds a Facebook place Page for "London, United Kingdom". Needs the app to have
// Page Public Metadata Access; without it this returns null and the reel posts with no location.
export async function findLocation(name, token) {
  try {
    const q = encodeURIComponent(name);
    const r = await graph("GET", `pages/search?q=${q}&fields=id,name,location&limit=10`, token);
    const hit = (r.data || []).find((p) => p.location && (p.location.latitude || p.location.city));
    return hit ? { id: hit.id, name: hit.name } : null;
  } catch (e) {
    log(`location search "${name}" failed: ${e.message}`);
    return undefined; // unknown: try again next time (null = searched, nothing found)
  }
}

// Seconds of an MP4, from its mvhd box.
function mp4Seconds(file) {
  const b = fs.readFileSync(file), i = b.indexOf("mvhd");
  if (i < 0) return 0;
  const v1 = b[i + 4] === 1;
  const ts = v1 ? b.readUInt32BE(i + 24) : b.readUInt32BE(i + 16);
  const dur = v1 ? Number(b.readBigUInt64BE(i + 28)) : b.readUInt32BE(i + 20);
  return ts ? dur / ts : 0;
}

// Reels over ~45 s fail Meta's direct upload from this app (2026-10-15, any token,
// any size), so those go by video_url through a temporary link; shorter ones upload
// directly and fall back to the link if that fails.
const DIRECT_MAX_SECONDS = 40;

// Cover: a random frame between 15% and 85% of the reel (skips the opening and the end),
// unless coverOffsetMs is given. It goes up as a picture (cover_url): Meta's thumb_offset
// makes every upload fail (2207077 / FILE_NOT_FOUND, 2026-10-15). A cover that can't be
// made is skipped, so the reel still posts with Instagram's own cover.
export async function publishReel({ igUserId, token, file, caption, locationId, coverOffsetMs }) {
  const seconds = mp4Seconds(file);
  if (coverOffsetMs == null && seconds) coverOffsetMs = Math.round(seconds * 1000 * (0.15 + Math.random() * 0.7));
  const cover = coverOffsetMs != null ? await coverLink(file, coverOffsetMs, seconds) : null;
  try {
    const fields = { media_type: "REELS", caption, share_to_feed: true,
      ...(locationId ? { location_id: locationId } : {}),
      ...(cover ? { cover_url: cover.url } : {}) };
    // On a slow or unsteady connection (a phone hotspot) Instagram sometimes drops an
    // upload (ProcessingFailedError / 2207077) and takes the same file a minute later,
    // so a failed round starts over with fresh containers, up to 3 rounds.
    let id = null;
    for (let round = 1; !id; round++) {
      try {
        if (seconds && seconds <= DIRECT_MAX_SECONDS) {
          try { id = await directUpload({ igUserId, token, file, fields }); }
          catch (e) { log(`direct upload failed (${e.message}); trying the link method`); }
        }
        if (!id) id = await linkUpload({ igUserId, token, file, fields });
      } catch (e) {
        // a blocked app or account does not come back by retrying
        if (round === 3 || /API access blocked|Cannot call API/.test(e.message)) throw e;
        log(`upload round ${round} failed (${e.message}); trying again in 30 s`);
        await sleep(30000);
      }
    }
    return await publishOnce({ igUserId, token, id, caption });
  } finally { cover?.close(); }
}

// The frame as a JPEG behind a temporary link (open until the reel is published).
async function coverLink(file, ms, seconds) {
  const jpg = file.replace(/\.mp4$/i, "") + ".cover.jpg";
  try {
    execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error",
      "-ss", (ms / 1000).toFixed(3), "-i", file, "-frames:v", "1", "-q:v", "2", jpg], { windowsHide: true });
    const t = await share(jpg);
    log(`cover: frame at ${(ms / 1000).toFixed(1)} s of ${seconds.toFixed(1)} s`);
    return { url: t.url, close: () => { t.close(); fs.rmSync(jpg, { force: true }); } };
  } catch (e) {
    log(`cover: skipped (${e.message.split("\n")[0]})`);
    fs.rmSync(jpg, { force: true });
    return null;
  }
}

// media_publish can answer an error (e.g. code 2 "unexpected error") although the reel
// went live (2026-10-15). Before failing or retrying, look for it on the account, so a
// reel is never posted twice.
async function publishOnce({ igUserId, token, id, caption }) {
  const since = Date.now() - 60000;
  const findLive = async () => {
    const m = await graph("GET", `${igUserId}/media?fields=id,caption,timestamp,permalink&limit=5`, token).catch(() => ({ data: [] }));
    return (m.data || []).find((x) => Date.parse(x.timestamp) >= since && (x.caption || "").slice(0, 80) === (caption || "").slice(0, 80));
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const pub = await graph("POST", `${igUserId}/media_publish`, token, { creation_id: id });
      const info = await graph("GET", `${pub.id}?fields=permalink`, token).catch(() => ({}));
      return { mediaId: pub.id, permalink: info.permalink || "" };
    } catch (e) {
      log(`publish attempt ${attempt}: ${e.message}`);
      for (let k = 0; k < 4; k++) {
        await sleep(10000);
        const live = await findLive();
        if (live) { log("publish: the reel is live despite the error"); return { mediaId: live.id, permalink: live.permalink || "" }; }
      }
      if (attempt === 3) throw e;
    }
  }
}

async function directUpload({ igUserId, token, file, fields }) {
  const size = fs.statSync(file).size;
  const container = await graph("POST", `${igUserId}/media`, token, { ...fields, upload_type: "resumable" });
  const id = container.id;
  const uri = container.uri || `https://rupload.facebook.com/ig-api-upload/${API}/${id}`;
  log(`upload: direct, container ${id}, ${(size / 1048576).toFixed(1)} MB`);
  const up = await fetch(uri, { method: "POST", headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(size) }, body: fs.readFileSync(file) });
  const upText = await up.text();
  if (!up.ok) throw new Error(`upload ${up.status} ${upText.slice(0, 160)}`);
  // status_code can read FINISHED although the upload phase failed (0 bytes stored),
  // so the per-phase report decides.
  for (let k = 0; k < 90; k++) {
    await sleep(10000);
    const s = await graph("GET", `${id}?fields=status_code,status,video_status`, token);
    const vs = s.video_status || {}, upPhase = vs.uploading_phase || {}, proc = vs.processing_phase || {};
    if (upPhase.status === "error" || proc.status === "error" || s.status_code === "ERROR" || s.status_code === "EXPIRED")
      throw new Error(`Instagram did not take the video: ${(upPhase.errors || proc.errors || [])[0]?.message || s.status || s.status_code}`);
    if (s.status_code === "FINISHED" && upPhase.status === "complete") return id;
  }
  throw new Error("Instagram still processing after 15 minutes");
}

async function linkUpload({ igUserId, token, file, fields }) {
  const t = await share(file);
  try {
    const container = await graph("POST", `${igUserId}/media`, token, { ...fields, video_url: t.url });
    const id = container.id;
    log(`upload: by link, container ${id}, ${(t.size / 1048576).toFixed(1)} MB`);
    for (let k = 0; k < 90; k++) {
      await sleep(10000);
      const s = await graph("GET", `${id}?fields=status_code,status`, token);
      if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
        // how much of the file Instagram took tells a cut download from a rejected video
        log(`upload: container ${id} ${s.status_code} after ${(k + 1) * 10} s; ${t.stats.hosted ? `from the website (${(t.size / 1048576).toFixed(1)} MB)` : `Instagram downloaded ${(t.stats.served / 1048576).toFixed(1)} of ${(t.size / 1048576).toFixed(1)} MB in ${t.stats.requests} request(s)`}`);
        throw new Error(`Instagram could not process the video: ${s.status || s.status_code}`);
      }
      if (s.status_code === "FINISHED") {
        if (t.stats.served < t.size) throw new Error(`Instagram says FINISHED but downloaded only ${t.stats.served} of ${t.size} bytes`);
        log(`upload: by link done, Instagram downloaded ${(t.stats.served / 1048576).toFixed(1)} MB`);
        return id;
      }
      if (k % 6 === 5) log(`upload: container ${id} still ${s.status_code}`);
    }
    throw new Error("Instagram still processing after 15 minutes");
  } finally { t.close(); }
}

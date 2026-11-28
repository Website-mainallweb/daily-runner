// YouTube Data API v3: upload a short and let YouTube publish it later.
// Unlike Instagram, YouTube schedules server-side — a video goes up as "private"
// with a publishAt time and YouTube makes it public at that moment, so the PC can
// be switched off straight after the morning click.
//
// One OAuth client (config.youtube.clientId/clientSecret, a "Desktop app" client),
// one refresh token per channel (config.youtube.channels.<brand>.refreshToken).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, log, FFMPEG } from "./util.mjs";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos";
const THUMB_URL = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
export const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];
// A "Desktop app" client may use any localhost port; youtube-connect.mjs listens here.
export const OOB_REDIRECT = "http://localhost:5191/youtube/callback";

const access = new Map(); // brand -> { token, expires }

export function channelCfg(cfg, brand) {
  const ch = cfg.youtube?.channels?.[brand];
  if (!ch?.refreshToken) throw new Error(`YouTube is not connected for ${brand} yet (run: node youtube-connect.mjs ${brand})`);
  return ch;
}

// A refresh token never expires on its own, so every call just mints a fresh
// access token and keeps it for the hour it lasts.
export async function token(cfg, brand) {
  const have = access.get(brand);
  if (have && have.expires > Date.now() + 60000) return have.token;
  const ch = channelCfg(cfg, brand);
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.youtube.clientId,
      client_secret: cfg.youtube.clientSecret,
      refresh_token: ch.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube login (${brand}): ${j.error_description || j.error || r.status}`);
  access.set(brand, { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 });
  return j.access_token;
}

// Swap the one-time code from the consent screen for a refresh token (youtube-connect.mjs).
export async function codeToRefreshToken(cfg, code, redirect = OOB_REDIRECT) {
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.youtube.clientId, client_secret: cfg.youtube.clientSecret,
      code, grant_type: "authorization_code", redirect_uri: redirect,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.error || `HTTP ${r.status}`);
  if (!j.refresh_token) throw new Error("Google sent no refresh token. Remove this app at myaccount.google.com/permissions and sign in again.");
  return j.refresh_token;
}

export async function myChannel(accessToken) {
  const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet,status&mine=true", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  const c = j.items?.[0];
  return c ? { id: c.id, title: c.snippet.title } : null;
}

// Upload one short, scheduled. publishAt is a Date (or null to publish at once).
// Returns { videoId, url }.
export async function uploadShort(cfg, brand, { file, title, description, tags = [], publishAt, lang, location, thumbnail = true, madeForKids = false }) {
  const t = await token(cfg, brand);
  const size = fs.statSync(file).size;
  const body = {
    snippet: {
      title: clip(title, 100),
      description: clip(description, 4900),
      tags: tags.slice(0, 30),
      categoryId: cfg.youtube?.categoryId || "22", // People & Blogs
      ...(lang ? { defaultLanguage: lang, defaultAudioLanguage: lang } : {}),
    },
    status: {
      privacyStatus: publishAt ? "private" : "public", // publishAt only works on a private video
      ...(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
      selfDeclaredMadeForKids: madeForKids,
      license: "youtube",
      embeddable: true,
    },
    // Tasbih shorts carry the same place their Instagram reels are tagged with.
    ...(location ? { recordingDetails: { locationDescription: location } } : {}),
  };
  const part = location ? "snippet,status,recordingDetails" : "snippet,status";

  // 1) start a resumable upload — Google replies with the URL to push the bytes to
  const start = await fetch(`${UPLOAD_URL}?uploadType=resumable&part=${part}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${t}`,
      "content-type": "application/json; charset=utf-8",
      "x-upload-content-length": String(size),
      "x-upload-content-type": "video/mp4",
    },
    body: JSON.stringify(body),
  });
  if (!start.ok) throw new Error(`YouTube upload start: ${await errText(start)}`);
  const session = start.headers.get("location");
  if (!session) throw new Error("YouTube upload start: no upload URL came back");

  // 2) push the file; a dropped upload is resumed rather than started over
  const video = await putWithResume(session, file, size);
  log(`YouTube: ${path.basename(file)} → ${video.id}${publishAt ? ` (goes live ${new Date(publishAt).toISOString()})` : ""}`);

  if (thumbnail) await setThumbnail(cfg, brand, video.id, file).catch((e) => log(`YouTube thumbnail: skipped (${e.message})`));
  return { videoId: video.id, url: `https://youtube.com/shorts/${video.id}` };
}

async function putWithResume(session, file, size) {
  let from = 0;
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(session, {
      method: "PUT",
      headers: {
        "content-length": String(size - from),
        "content-type": "video/mp4",
        ...(from ? { "content-range": `bytes ${from}-${size - 1}/${size}` } : {}),
      },
      body: fs.createReadStream(file, { start: from }),
      duplex: "half",
    }).catch((e) => ({ ok: false, status: 0, networkError: e }));

    if (r.ok) return await r.json();
    if (attempt >= 4) throw new Error(`YouTube upload: ${r.networkError?.message || (await errText(r))}`);
    // 308 = keep going; 5xx and dropped connections are worth another round
    if (r.status && r.status !== 308 && r.status < 500) throw new Error(`YouTube upload: ${await errText(r)}`);
    from = r.status === 308 ? nextByte(r) : await askOffset(session, size);
    log(`YouTube upload interrupted; resuming at ${(from / 1048576).toFixed(1)} MB`);
    await new Promise((s) => setTimeout(s, 3000 * attempt));
  }
}

function nextByte(r) {
  const m = /bytes=0-(\d+)/.exec(r.headers?.get?.("range") || "");
  return m ? Number(m[1]) + 1 : 0;
}

async function askOffset(session, size) {
  const r = await fetch(session, { method: "PUT", headers: { "content-range": `bytes */${size}` } }).catch(() => null);
  return r && r.status === 308 ? nextByte(r) : 0;
}

// The cover: one random frame of the short, the same idea as the Instagram cover.
// Needs a verified channel; without that YouTube refuses it and keeps its own pick.
export async function setThumbnail(cfg, brand, videoId, file) {
  const jpg = file.replace(/\.mp4$/i, "") + ".yt-thumb.jpg";
  const seconds = durationOf(file);
  const at = seconds ? seconds * (0.15 + Math.random() * 0.7) : 1;
  try {
    execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error",
      "-ss", at.toFixed(3), "-i", file, "-frames:v", "1", "-q:v", "2", jpg], { windowsHide: true });
    const t = await token(cfg, brand);
    const r = await fetch(`${THUMB_URL}?videoId=${videoId}`, {
      method: "POST",
      headers: { authorization: `Bearer ${t}`, "content-type": "image/jpeg" },
      body: fs.readFileSync(jpg),
    });
    if (!r.ok) throw new Error(await errText(r));
    log(`YouTube thumbnail: frame at ${at.toFixed(1)} s`);
  } finally { fs.rmSync(jpg, { force: true }); }
}

export function durationOf(file) {
  try {
    const out = execFileSync(FFMPEG, ["-hide_banner", "-i", file],
      { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    return parseDur(String(out));
  } catch (e) { return parseDur(String(e.stderr || "")); }
}
function parseDur(s) {
  const m = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(s);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

async function errText(r) {
  const body = await r.text?.().catch(() => "") || "";
  try { return JSON.parse(body).error?.message || body.slice(0, 300); } catch { return `HTTP ${r.status} ${body.slice(0, 300)}`; }
}
const clip = (s, n) => (s || "").length > n ? (s || "").slice(0, n - 1) + "…" : (s || "");

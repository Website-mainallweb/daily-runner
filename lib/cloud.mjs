// GitHub Actions has no disk that lasts between runs, so the robot's config and its
// memory (what was posted, what is on YouTube, the reel makers' day/rank) live on the
// website, in tools/data/robot/ (not reachable from the web), behind the robot key.
//   node cloud.mjs pull   before a run: website → config.json + state/
//   node cloud.mjs push   after a run: the files that changed → website
// pushChanged() is also called after every post, so a run that is killed half-way
// never makes the next one post the same reel again.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, STATE_DIR, log } from "./util.mjs";

// website name → local file
export const FILES = {
  "config.json": path.join(ROOT, "config.json"),
  "posted.json": path.join(STATE_DIR, "posted.json"),
  "youtube-scheduled.json": path.join(STATE_DIR, "youtube-scheduled.json"),
  "tool-tasbih.json": path.join(STATE_DIR, "tool-tasbih.json"),
  "tool-bhaktinamjap.json": path.join(STATE_DIR, "tool-bhaktinamjap.json"),
};

const pulled = new Map(); // name -> hash of what came from the website

function site() {
  const url = process.env.REMOTE_URL;
  const key = process.env.ROBOT_KEY;
  if (!key || !url) throw new Error("ROBOT_KEY / REMOTE_URL are not set");
  return { url, key };
}
const hash = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

async function call(action, name, body) {
  const { url, key } = site();
  const r = await fetch(`${url}/robot.php?action=${action}&name=${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "x-robot-key": key, "content-type": "application/octet-stream" },
    body: body ?? "",
    signal: AbortSignal.timeout(60000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`robot.php ${action} ${name}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

export async function pullAll() {
  for (const [name, file] of Object.entries(FILES)) {
    const buf = await call("file_get", name);
    if (buf === null) { pulled.set(name, null); continue; }
    JSON.parse(buf.toString("utf8")); // never write a broken file
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    pulled.set(name, hash(buf));
  }
  if (!fs.existsSync(FILES["config.json"])) throw new Error("no config.json on the website yet");
  log(`cloud: pulled ${[...pulled.values()].filter(Boolean).length} files from the website`);
}

// Only what this run changed goes back, so two runs at once (a timed one and a
// phone one) do not undo each other's work.
export async function pushChanged(names = Object.keys(FILES)) {
  let n = 0;
  for (const name of names) {
    const file = FILES[name];
    if (!fs.existsSync(file)) continue;
    const buf = fs.readFileSync(file);
    try { JSON.parse(buf.toString("utf8")); } catch { continue; }
    const h = hash(buf);
    if (pulled.get(name) === h) continue;
    await call("file_put", name, buf);
    pulled.set(name, h);
    n++;
  }
  if (n) log(`cloud: saved ${n} file(s) to the website`);
}

// Seed the website from this PC once (node cloud.mjs seed), or push by hand.
export async function pushAll() {
  for (const [name, file] of Object.entries(FILES)) {
    if (!fs.existsSync(file)) continue;
    await call("file_put", name, fs.readFileSync(file));
    console.log(`sent ${name}`);
  }
}

// The PC panel: start from the website's config (the GitHub robot may have added
// accounts or a new login), and send every save back.
function keyFromLocalConfig() {
  if (process.env.ROBOT_KEY) return true;
  try {
    const c = JSON.parse(fs.readFileSync(FILES["config.json"], "utf8"));
    if (!c.remote?.key) return false;
    process.env.ROBOT_KEY = c.remote.key;
    process.env.REMOTE_URL ||= c.remote.url;
    return true;
  } catch { return false; }
}
export async function pullConfigFromSite() {
  if (!keyFromLocalConfig()) return false;
  const buf = await call("file_get", "config.json");
  if (!buf) return false;
  JSON.parse(buf.toString("utf8"));
  fs.writeFileSync(FILES["config.json"], buf);
  return true;
}
export async function pushConfigToSite() {
  if (!keyFromLocalConfig()) return;
  await call("file_put", "config.json", fs.readFileSync(FILES["config.json"]));
}

// GitHub: the run's log goes to the website (robot.php log_add), not to GitHub's
// public run page.
export async function pushLog(lines) {
  if (!lines.length) return;
  const { url, key } = site();
  await fetch(`${url}/robot.php?action=log_add`, {
    method: "POST", headers: { "x-robot-key": key, "content-type": "text/plain; charset=utf-8" },
    body: lines.join(String.fromCharCode(10)), signal: AbortSignal.timeout(30000),
  }).catch(() => {});
}

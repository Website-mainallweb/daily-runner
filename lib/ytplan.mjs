// One day's YouTube shorts for a chosen date (today … 7 days ahead).
//
// BhaktiNamJap — 8 shorts, one every 3 hours. One endless cycle of six
//   (theme 1 × Radha/Sitaram/Om, then theme 2 × the same three); each day takes the
//   next eight of it, so day 2 carries on where day 1 stopped.
// Tasbih — 11 shorts, one every 2 h 10 m. Language runs 1→11 while the name cycles
//   1-2-3 beside it; the theme is the same for the whole day and alternates per day.
//
// Both cycles are worked out from the date itself (days since CYCLE_EPOCH), so any
// date can be scheduled in any order and still gets the names and theme it would
// have had in sequence.
import fs from "node:fs";
import path from "node:path";
import { ROOT, STATE_DIR, readJson, writeJson } from "./util.mjs";

export const SCHEDULED_FILE = path.join(STATE_DIR, "youtube-scheduled.json");
const CYCLE_EPOCH = "2026-10-16"; // the first short went up this day: cycle position 0
export const DAYS_AHEAD = 7;       // the phone offers today and the next 7 days
const PAST_MARGIN_MIN = 15;        // a slot this close (or already gone) is skipped

export const BRANDS = {
  bhaktinamjap: {
    names: ["shriradha", "sitaram", "omnamah"],
    themes: ["dark", "light"],
    perDay: 8,
    everyMinutes: 180,
    startTime: "05:30",
    timeZone: "Asia/Kolkata",
    langs: [null], // one channel, one language
  },
  tasbih: {
    names: ["subhanallah", "alhamdulillah", "allahuakbar"],
    themes: ["light", "heritage"],
    perDay: 11,
    everyMinutes: 130, // 2 h 10 m
    startTime: "06:00",
    timeZone: "Asia/Kolkata",
    langs: ["en", "ar", "id", "ur", "tr", "bn", "ms", "fr", "de", "ru", "es"],
  },
};

// The reel maker's naam track for each BhaktiNamJap name (tools/bhaktinamjap/app.js).
const NAAM_TRACK = { shriradha: "radha-main", sitaram: "sitaram", omnamah: "om-namah" };

// What the config says for this brand, with anything the user set in config.youtube on top.
export function brandPlan(cfg, brand) {
  const base = BRANDS[brand];
  if (!base) throw new Error(`no YouTube plan for brand "${brand}"`);
  return { ...base, ...(cfg.youtube?.channels?.[brand]?.plan || {}) };
}

// ---- what is already on YouTube: state/youtube-scheduled.json ----
//   { brand: { "YYYY-MM-DD": { "<slot no>": { at, name, lang, theme, url, videoId } } } }
export const readScheduled = () => readJson(SCHEDULED_FILE, {});
export function markScheduled(brand, date, slot, rec) {
  const all = readScheduled();
  ((all[brand] ||= {})[date] ||= {})[slot] = rec;
  writeJson(SCHEDULED_FILE, all);
}

// Today and the next DAYS_AHEAD days, as YYYY-MM-DD in the plan's time zone.
export function bookableDays(cfg, brand = "tasbih", now = new Date()) {
  const tz = brandPlan(cfg, brand).timeZone;
  const today = dayIn(tz, now);
  return Array.from({ length: DAYS_AHEAD + 1 }, (_, k) => addDays(today, k));
}

// The day's slots for `date` (YYYY-MM-DD; default today). Each slot says whether it
// can still go up: `past` (its time has gone by) or `done` (already on YouTube).
export function planDay(cfg, brand, date = null, now = new Date()) {
  const p = brandPlan(cfg, brand);
  const day = date || dayIn(p.timeZone, now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`bad date "${day}"`);
  const n = daysBetween(CYCLE_EPOCH, day);
  const [h, m] = p.startTime.split(":").map(Number);
  const first = zonedOn(p.timeZone, day, h, m);
  const already = readScheduled()[brand]?.[day] || {};
  const slots = [];

  for (let i = 0; i < p.perDay; i++) {
    const at = new Date(first.getTime() + i * p.everyMinutes * 60000);
    let name, theme, lang;
    if (brand === "bhaktinamjap") {
      const cycle = p.names.length * p.themes.length;
      const pos = (((n * p.perDay + i) % cycle) + cycle) % cycle;
      name = p.names[pos % p.names.length];
      theme = p.themes[Math.floor(pos / p.names.length)];
    } else {
      lang = p.langs[i % p.langs.length];
      name = p.names[i % p.names.length];
      theme = p.themes[((n % p.themes.length) + p.themes.length) % p.themes.length];
    }
    const done = already[i + 1] || null;
    const past = at.getTime() < now.getTime() + PAST_MARGIN_MIN * 60000;
    slots.push({ i, n: i + 1, at, day, brand, name, theme, lang, done, past, ...slotContent(cfg, brand, { name, theme, lang }) });
  }
  return { brand, day, plan: p, slots };
}

// Short summary for the phone page: per brand, per bookable day, what is up already.
export function scheduleSummary(cfg, now = new Date()) {
  const out = {};
  for (const brand of Object.keys(BRANDS)) {
    if (!cfg.youtube?.channels?.[brand]?.refreshToken) continue;
    out[brand] = {};
    for (const day of bookableDays(cfg, brand, now)) {
      const { slots } = planDay(cfg, brand, day, now);
      out[brand][day] = {
        total: slots.length,
        done: slots.filter((s) => s.done).length,
        open: slots.filter((s) => !s.done && !s.past).length,
        items: slots.filter((s) => s.done).map((s) => ({
          n: s.n, t: hhmm(s.at, s.plan?.timeZone || BRANDS[brand].timeZone), l: label(s), u: s.done.url,
        })),
      };
    }
  }
  return out;
}

const label = (s) => [s.lang, s.name, s.theme].filter(Boolean).join(" · ");
function hhmm(d, tz) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

// ---- what goes on the short: settings for the reel maker, title, description ----

// The account whose captions and tool settings this slot borrows: the one for
// that language (tasbih), or the brand's first account (BhaktiNamJap).
function sourceAccount(cfg, brand, lang) {
  const list = (cfg.accounts || []).filter((a) => a.brand === brand);
  return (lang ? list.find((a) => a.lang === lang) : null) || list[0] || null;
}

function slotContent(cfg, brand, { name, theme, lang }) {
  const acc = sourceAccount(cfg, brand, lang);
  const reel = (acc?.reels || []).find((r) => r.name === name) || (acc?.reels || [])[0];
  const settings = {
    ...(acc?.tool || {}),
    ...(reel?.tool || {}),
    theme,
    ...(brand === "bhaktinamjap" ? { naamAudio: NAAM_TRACK[name] || "radha-main" } : {}),
  };
  const description = (cfg.youtube?.channels?.[brand]?.descriptions?.[lang || "en"] ?? reel?.caption ?? "").trim();
  return {
    settings,
    handle: acc?.handle || "",
    title: titleFor(brand, name, lang, settings.count),
    description,
    tags: tagsFor(brand, name, lang),
    // Tasbih shorts carry the same place the account's reels are tagged with.
    location: brand === "tasbih" ? (reel?.location || "") : "",
  };
}

// ---- titles, in the language of the short ----
// The reel makers already ship the names and the site's own headline for every
// language (tools/<brand>/data.js), so the title says the same thing the page does.
let DATA = {};
function toolData(brand) {
  if (DATA[brand]) return DATA[brand];
  const f = path.join(ROOT, "tools", brand, "data.js");
  const win = {};
  try { new Function("window", fs.readFileSync(f, "utf8"))(win); } catch { /* fall back below */ }
  return (DATA[brand] = win.REEL_DATA || {});
}

export function nameLabel(brand, name, lang) {
  const d = toolData(brand);
  const dhikr = (d.dhikr || []).find((x) => x.id === name);
  if (lang && (d.arabicScript || []).includes(lang) && dhikr?.n) return dhikr.n; // ar/ur: Arabic script
  return d.nameLabels?.[lang]?.[name] || dhikr?.t || dhikr?.n || name;
}

const BNJ_TITLES = { shriradha: "Radhe Radhe", sitaram: "Sita Ram", omnamah: "Om Namah Shivay" };

// The count in the page's own numerals, the same rule the site and the reels follow
// (ar/ur/bn/hi show their own digits).
const NUMERALS = { ar: "arab", ur: "arabext", bn: "beng", hi: "deva" };
export function countLabel(n, lang) {
  const nu = NUMERALS[lang];
  try { return new Intl.NumberFormat(nu ? `${lang}-u-nu-${nu}` : lang || "en").format(n); }
  catch { return String(n); }
}

export function titleFor(brand, name, lang, count) {
  if (brand === "bhaktinamjap") return `${BNJ_TITLES[name] || name} · ${countLabel(count || 108, "en")} Naam Jap 🙏 #Shorts`;
  const d = toolData(brand);
  const label = nameLabel(brand, name, lang);
  const sub = d.hero?.[lang]?.sub || d.hero?.en?.sub || "Digital Tasbih Counter";
  return `${label} × ${countLabel(count || 33, lang)} 📿 ${sub} #Shorts`;
}

export function tagsFor(brand, name, lang) {
  if (brand === "bhaktinamjap")
    return ["nam jap", "naam jap counter", "bhakti", "radha", "sita ram", "om namah shivay", "jap counter", "shorts"];
  const label = nameLabel(brand, name, lang);
  return [label, name, "tasbih", "tasbih counter", "dhikr", "zikr", "digital tasbih", "tasbih counts", "shorts"]
    .filter((x, i, a) => x && a.indexOf(x) === i);
}

// ---- dates and times ----
// hh:mm on a given calendar date in that time zone, as a real moment
function zonedOn(tz, ymd, h, m) {
  const [Y, M, D] = ymd.split("-").map(Number);
  const wanted = Date.UTC(Y, M - 1, D, h, m, 0);
  let t = wanted;
  for (let k = 0; k < 4; k++) {
    const q = parts(new Date(t), tz);
    t += wanted - Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second);
  }
  return new Date(t);
}
export function dayIn(tz, d) {
  const p = parts(d, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
export function addDays(ymd, k) {
  const [Y, M, D] = ymd.split("-").map(Number);
  return new Date(Date.UTC(Y, M - 1, D + k)).toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  const t = (s) => { const [Y, M, D] = s.split("-").map(Number); return Date.UTC(Y, M - 1, D); };
  return Math.round((t(b) - t(a)) / 86400000);
}
function parts(d, tz) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  return Object.fromEntries(f.formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
}

/* The control panel: settings in, a live preview and an MP4 out. */
(function () {
  "use strict";

  var D = window.REEL_DATA;
  var NAMES = { en: "English", ar: "العربية", id: "Bahasa Indonesia", ur: "اردو", tr: "Türkçe", bn: "বাংলা",
    ms: "Bahasa Melayu", fr: "Français", de: "Deutsch", ru: "Русский", hi: "हिन्दी", es: "Español" };
  var LINK_IN_BIO = { en: "Link in bio", ar: "الرابط في البايو", id: "Link di bio", ur: "لنک بائیو میں",
    tr: "Link biyografide", bn: "লিংক বায়োতে", ms: "Pautan di bio", fr: "Lien en bio", de: "Link in der Bio",
    ru: "Ссылка в профиле", hi: "लिंक बायो में", es: "Enlace en la bio" };
  var NATIVE_LANGS = { ar: 1, ur: 1, bn: 1, hi: 1 };
  /* Follow-along words per language. {n} the count, {name} the dhikr, {d} the
     day. hookLong stands in for the hook when the name is long; site is the
     line over the website button, endSub the end card's line over it. */
  var FOLLOW = {
    en: { hook: "Let's do {n} {name} together 📿", hookLong: "Let's recite this {n} times together 📿",
      site: "Free online tasbih counter 👇", end: "MashaAllah! 🤲", endSub: "Count your daily dhikr online, free", dayText: "Day {d}" },
    ar: { hook: "لنقل {name} {n} مرة معًا 📿", hookLong: "لنردّد هذا الذكر {n} مرة معًا 📿",
      site: "عدّاد تسبيح مجاني على الإنترنت 👇", end: "ما شاء الله! 🤲", endSub: "احسب أذكارك اليومية مجانًا على الإنترنت", dayText: "اليوم {d}" },
    id: { hook: "Yuk baca {name} {n}x bersama 📿", hookLong: "Yuk baca dzikir ini {n}x bersama 📿",
      site: "Penghitung tasbih online gratis 👇", end: "MasyaAllah! 🤲", endSub: "Hitung dzikir harianmu online, gratis", dayText: "Hari ke-{d}" },
    ur: { hook: "آئیں مل کر {n} بار {name} پڑھیں 📿", hookLong: "آئیں مل کر یہ ذکر {n} بار پڑھیں 📿",
      site: "مفت آن لائن تسبیح کاؤنٹر 👇", end: "ماشاءاللہ! 🤲", endSub: "اپنے روزانہ اذکار آن لائن مفت گنیں", dayText: "دن {d}" },
    tr: { hook: "Hadi birlikte {n} kez {name} diyelim 📿", hookLong: "Hadi bu zikri birlikte {n} kez okuyalım 📿",
      site: "Ücretsiz online tesbih sayacı 👇", end: "Maşallah! 🤲", endSub: "Günlük zikirlerini online ve ücretsiz say", dayText: "{d}. Gün" },
    bn: { hook: "চলুন একসাথে {n} বার {name} পড়ি 📿", hookLong: "চলুন একসাথে এই জিকির {n} বার পড়ি 📿",
      site: "ফ্রি অনলাইন তাসবিহ কাউন্টার 👇", end: "মাশাআল্লাহ! 🤲", endSub: "প্রতিদিনের জিকির অনলাইনে গুনুন, ফ্রি", dayText: "দিন {d}" },
    ms: { hook: "Jom baca {name} {n} kali bersama 📿", hookLong: "Jom baca zikir ini {n} kali bersama 📿",
      site: "Pengira tasbih dalam talian percuma 👇", end: "MasyaAllah! 🤲", endSub: "Kira zikir harian anda dalam talian, percuma", dayText: "Hari {d}" },
    fr: { hook: "Disons {n} fois {name} ensemble 📿", hookLong: "Récitons ce dhikr {n} fois ensemble 📿",
      site: "Compteur de tasbih en ligne gratuit 👇", end: "MashaAllah ! 🤲", endSub: "Compte ton dhikr quotidien en ligne, gratuitement", dayText: "Jour {d}" },
    de: { hook: "Lass uns gemeinsam {n}× {name} sagen 📿", hookLong: "Lass uns diesen Dhikr gemeinsam {n}× sprechen 📿",
      site: "Kostenloser Online-Tasbih-Zähler 👇", end: "MashaAllah! 🤲", endSub: "Zähle deinen täglichen Dhikr online – kostenlos", dayText: "Tag {d}" },
    ru: { hook: "Давайте вместе {n} раз скажем {name} 📿", hookLong: "Давайте вместе прочитаем этот зикр {n} раз 📿",
      site: "Бесплатный онлайн-счётчик тасбиха 👇", end: "МашаАллах! 🤲", endSub: "Считайте ежедневный зикр онлайн бесплатно", dayText: "День {d}" },
    hi: { hook: "आइए साथ में {n} बार {name} पढ़ें 📿", hookLong: "आइए साथ में यह ज़िक्र {n} बार पढ़ें 📿",
      site: "फ्री ऑनलाइन तस्बीह काउंटर 👇", end: "माशाअल्लाह! 🤲", endSub: "अपना रोज़ का ज़िक्र ऑनलाइन गिनें, फ्री", dayText: "दिन {d}" },
    es: { hook: "Digamos {n} veces {name} juntos 📿", hookLong: "Recitemos este dhikr {n} veces juntos 📿",
      site: "Contador de tasbih online gratis 👇", end: "¡MashaAllah! 🤲", endSub: "Cuenta tu dhikr diario online, gratis", dayText: "Día {d}" }
  };
  var KEY = "reelmaker.v2";

  function $(id) { return document.getElementById(id); }
  function defaultHead(lang) { return { domain: "tasbihcounts.com", headline: D.hero[lang].h1, cta: LINK_IN_BIO[lang] }; }
  function head() { return Object.assign(defaultHead(st.lang), st.head[st.lang] || {}); }
  function defaultFollow(lang) {
    /* No address in the film (Instagram cannot link it anyway): "Link in bio". */
    return Object.assign({ domain: "", bio: (lang === "en" ? "Link in profile bio" : LINK_IN_BIO[lang] || LINK_IN_BIO.en) + " 👆" }, FOLLOW[lang] || FOLLOW.en);
  }
  /* The editable follow-along fields and their inputs. */
  var FIELDS = ["hook", "site", "domain", "end", "endSub", "bio", "dayText"];
  var FIELD_IDS = { hook: "fHook", site: "fSite", domain: "fDomain", end: "fEnd", endSub: "fEndSub", bio: "fBio", dayText: "fDayText" };
  function follow() { return Object.assign(defaultFollow(st.lang), (st.follow || {})[st.lang] || {}); }
  /* The series day: set once, then it moves on by itself every calendar day. */
  function todayStr() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function dayMs(str) { var p = String(str).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
  function dayNumber() { return Math.max(1, Math.round((dayMs(todayStr()) - dayMs(st.dayStart || todayStr())) / 864e5) + 1); }

  /* The defaults read like a real account part-way through its day: four
     malas already banked, a long-running total and a rank to match. */
  var st = {
    lang: "en", dhikr: "subhanallah", count: 33, countCustom: "", interval: 0.8, speedCustom: "",
    theme: "light", barStyle: "emerald", logo: true,
    head: {}, bottom: "", rank: 96800, start: { today: 132, mala: 4, total: 18452 }, hold: 1.5,
    native: false, congrats: true, sound: true, bubbles: true,
    layout: "follow", cta: true, rankLive: true, music: "", musicVol: 100, tapVol: 56, voiceOn: true, voiceVol: 50,
    follow: {}, dayOn: true, dayStart: todayStr(), chime: true
  };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* defaults */ }
  /* 2026-10-14: once, onto the follow-along defaults (tap sound only, about
     a second a count); everything stays changeable after. */
  if (!st.followV1) {
    st.followV1 = true; st.layout = "follow"; st.music = ""; st.sound = true; st.interval = 1; st.speedCustom = "";
    st.follow = st.follow || {}; st.dayStart = st.dayStart || todayStr(); if (st.dayOn == null) st.dayOn = true;
  }
  /* 2026-10-14, later: the Onyx look (black beads, green count) and no
     address in the film. */
  /* 2026-10-14, later still: the Onyx reel with the website's own counter in
     the middle ("Website counter") becomes the default, once. */
  /* Two layouts only since 2026-10-14 (user): "Website counter" (the follow
     layout in its site style) and "Full screen card". "With header" and the
     other follow styles are no longer offered; a saved one lands here. */
  if (st.layout !== "card" && st.layout !== "ring") st.layout = "follow";
  st.fstyle = "site";
  /* Numbers in the language's own digits by default, as the website now does
     (٣٣ / ۳۳ / ३३ / ৩৩); moved over once, then the checkbox decides. */
  if (!st.nativeV2) { st.nativeV2 = true; st.native = true; }
  if (!st.followV3) { st.followV3 = true; st.followV2 = true; st.fstyle = "site"; }
  if (!st.followV2) {
    st.followV2 = true; st.fstyle = "onyx";
    Object.keys(st.follow || {}).forEach(function (l) { delete st.follow[l].domain; });
  }
  /* st.seed: this film's bubbles, new after every video. st.journal: where the
     last video ended ({ total, rank }), so the next one carries on from it. */
  function newSeed() { return 1 + Math.floor(Math.random() * 1e9); }
  if (!st.seed) st.seed = newSeed();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private window */ } }

  /* ---------- the form ---------- */
  D.langs.forEach(function (l) {
    var o = document.createElement("option"); o.value = l; o.textContent = NAMES[l]; $("lang").appendChild(o);
  });
  D.dhikr.forEach(function (d) {
    var o = document.createElement("option"); o.value = d.id; o.textContent = d.t + "  —  " + d.n; $("dhikr").appendChild(o);
  });

  function segValue(seg, v, customWrap) {
    var hit = false;
    seg.querySelectorAll("button").forEach(function (b) {
      var on = b.dataset.v !== "custom" && Number(b.dataset.v) === Number(v);
      if (on) hit = true;
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (!hit) seg.querySelector('[data-v="custom"]').setAttribute("aria-pressed", "true");
    customWrap.classList.toggle("on", !hit);
  }

  function fill() {
    $("lang").value = st.lang;
    $("dhikr").value = st.dhikr;
    segValue($("countSeg"), st.count, $("countCustomWrap"));
    $("countCustom").value = st.countCustom;
    segValue($("speedSeg"), st.interval, $("speedCustomWrap"));
    $("speedCustom").value = st.speedCustom;
    var h = head();
    $("hDomain").value = h.domain; $("hHeadline").value = h.headline; $("hCta").value = h.cta;
    pressSeg($("themeSeg"), st.theme);
    pressSeg($("barSeg"), st.barStyle);
    $("logo").checked = st.logo;
    pressSeg($("layoutSeg"), st.layout);
    $("cta").checked = st.cta;
    var fl = st.layout === "follow", rg = st.layout === "ring";
    $("ctaRow").style.display = st.layout === "header" ? "none" : "";
    $("ctaLabel").textContent = fl || rg ? "End card (MashaAllah + website, Link in bio, 2.5 s)" : "End CTA (last 2 seconds: header text full screen)";
    $("bottomField").style.display = st.layout === "header" ? "" : "none";
    $("followField").style.display = fl ? "" : "none";
    $("topField").style.display = fl || rg ? "none" : "";
    /* The website counter inside the reel takes the counter theme (Light or Heritage). */
    $("themeField").style.display = fl && st.fstyle !== "site" ? "none" : "";
    $("bubblesRow").style.display = $("congratsRow").style.display = fl || rg ? "none" : "";
    var f = follow();
    FIELDS.forEach(function (k) { $(FIELD_IDS[k]).value = f[k]; });
    $("dayOn").checked = st.dayOn; $("dayNum").value = dayNumber(); $("dayNum").disabled = !st.dayOn;
    $("bottomText").value = st.bottom;
    $("rank").value = st.rank;
    $("rankLive").checked = st.rankLive;
    $("rank").disabled = st.rankLive;
    $("stToday").value = st.start.today; $("stMala").value = st.start.mala; $("stTotal").value = st.start.total;
    $("hold").value = st.hold;
    $("native").checked = st.native;
    $("nativeRow").style.display = NATIVE_LANGS[st.lang] ? "" : "none";
    $("congrats").checked = st.congrats;
    $("bubbles").checked = st.bubbles;
    $("sound").checked = st.sound;
    $("chime").checked = st.chime !== false;
    $("music").value = st.music;
    $("tapVol").value = st.tapVol; $("tapVolVal").textContent = st.tapVol + "%";
    $("tapVolRow").style.display = st.sound ? "" : "none";
    $("musicVol").value = st.musicVol;
    $("musicVolVal").textContent = st.musicVol + "%";
    $("musicVolRow").style.display = st.music ? "" : "none";
    $("voiceOn").checked = st.voiceOn !== false;
    $("voiceVol").value = st.voiceVol == null ? 100 : st.voiceVol;
    $("voiceVolVal").textContent = $("voiceVol").value + "%";
    renderVoiceSlots();
  }

  function pressSeg(seg, v) {
    seg.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); });
  }

  function num(v, lo, hi, dflt) { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : dflt; }

  $("countSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v === "custom") {
      $("countCustomWrap").classList.add("on");
      segValue($("countSeg"), -1, $("countCustomWrap"));
      $("countCustom").focus();
      if (st.countCustom) { st.count = num(st.countCustom, 1, 1000, 33); changed(); }
      return;
    }
    st.count = Number(b.dataset.v); changed();
  });
  $("countCustom").addEventListener("input", function () {
    st.countCustom = this.value;
    var v = Math.round(num(this.value, 1, 1000, 0));
    if (v) { st.count = v; changed(true); }
  });
  $("speedSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v === "custom") {
      $("speedCustomWrap").classList.add("on");
      segValue($("speedSeg"), -1, $("speedCustomWrap"));
      $("speedCustom").focus();
      if (st.speedCustom) { st.interval = num(st.speedCustom, 0.2, 5, 0.8); changed(); }
      return;
    }
    st.interval = Number(b.dataset.v); changed();
  });
  $("speedCustom").addEventListener("input", function () {
    st.speedCustom = this.value;
    var v = num(this.value, 0.2, 5, 0);
    if (v) { st.interval = v; changed(true); }
  });
  $("lang").addEventListener("change", function () { st.lang = this.value; changed(); });
  $("dhikr").addEventListener("change", function () { st.dhikr = this.value; changed(); });
  ["hDomain", "hHeadline", "hCta"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      st.head[st.lang] = { domain: $("hDomain").value, headline: $("hHeadline").value, cta: $("hCta").value };
      changed(true);
    });
  });
  FIELDS.forEach(function (k) {
    $(FIELD_IDS[k]).addEventListener("input", function () {
      st.follow = st.follow || {};
      var o = st.follow[st.lang] = st.follow[st.lang] || {};
      o[k] = this.value;
      changed(true);
    });
  });
  $("followReset").addEventListener("click", function () { if (st.follow) delete st.follow[st.lang]; changed(); });
  $("dayOn").addEventListener("change", function () { st.dayOn = this.checked; changed(); });
  $("dayNum").addEventListener("input", function () {
    var n = Math.round(num(this.value, 1, 9999, 0)); if (!n) return;
    st.dayStart = (function () { var d = new Date(dayMs(todayStr()) - (n - 1) * 864e5); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); })();
    changed(true);
  });
  $("copyCaption").addEventListener("click", function () {
    var ta = $("caption"); ta.select();
    (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).catch(function () { document.execCommand("copy"); });
    this.textContent = "Copied ✓"; var b = this; setTimeout(function () { b.textContent = "Copy"; }, 1500);
  });
  $("topReset").addEventListener("click", function () { delete st.head[st.lang]; changed(); });
  $("themeSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (b) { st.theme = b.dataset.v; changed(); }
  });
  $("barSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (b) { st.barStyle = b.dataset.v; changed(); }
  });
  $("logo").addEventListener("change", function () { st.logo = this.checked; changed(); });
  $("layoutSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (b) { st.layout = b.dataset.v; changed(); }
  });
  $("cta").addEventListener("change", function () { st.cta = this.checked; changed(); });
  $("bottomText").addEventListener("input", function () { st.bottom = this.value; changed(true); });
  $("rank").addEventListener("input", function () { st.rank = Math.round(num(this.value, 0, 1e9, 0)); changed(true); });
  $("rankLive").addEventListener("change", function () { st.rankLive = this.checked; changed(); });

  /* ---------- live rank ----------
     The board's own standing for a total, read from tasbihcounts.com without
     writing anything (GET /api/rank/?total=N). Two lookups per film: the
     total before the mala, and the total after it, so the rank moves in the
     reel exactly as it would on the site. Cached per total. */
  var RANK_BASES = (location.hostname === "localhost" ? ["http://localhost:3000"] : []).concat(["https://tasbihcounts.com"]);
  var rankCache = {};
  function lookupRank(total) {
    if (rankCache[total] !== undefined) return Promise.resolve(rankCache[total]);
    var i = 0;
    function next() {
      if (i >= RANK_BASES.length) return Promise.reject(new Error("rank unavailable"));
      var base = RANK_BASES[i++];
      var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, 6000);
      return fetch(base + "/api/rank/?total=" + total, { signal: ctrl.signal, cache: "no-store" })
        .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error("http " + r.status); return r.json(); })
        .then(function (b) {
          if (!("rank" in b)) throw new Error("bad reply");
          rankCache[total] = b.rank == null ? 0 : b.rank;
          return rankCache[total];
        })
        .catch(next);
    }
    return next();
  }
  function shortRank(n) {
    if (!(n > 0)) return "—";
    return "#" + (n < 10000 ? n : n < 100000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K"
      : n < 1000000 ? Math.round(n / 1000) + "K" : (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M");
  }
  /* A small, steady climb: 0.2–0.6% of the rank, from the film's seed so the
     preview and the export agree. */
  function rankStep(rank, seed) {
    var x = Math.sin(seed) * 10000; x -= Math.floor(x);
    return Math.max(1, Math.round(rank * (0.002 + 0.004 * x)));
  }
  /* The rank only ever climbs from one video to the next: never worse than
     where the last video ended, and better again once the mala is banked. */
  async function applyRank(c) {
    var before = c.start.total, after = before + c.count, r0 = st.rank, r1 = 0, note = "";
    if (st.rankLive) {
      $("rankInfo").textContent = "Fetching live rank…";
      try { var r = await Promise.all([lookupRank(before), lookupRank(after)]); r0 = r[0]; r1 = r[1]; }
      catch (e) { note = "Live rank na malyo (internet?). "; }
    }
    var cap = st.journal && st.journal.rank;
    if (cap > 0 && !(r0 > 0 && r0 < cap)) r0 = Math.max(1, cap - rankStep(cap, c.seed));
    if (r0 > 0 && !(r1 > 0 && r1 < r0)) r1 = r0 > 1 ? Math.max(1, r0 - rankStep(r0, c.seed + 1)) : 1;
    c.rank = r0; c.rankAfter = r1;
    $("rankInfo").textContent = note + "Total " + before.toLocaleString("en-US") + " = " + shortRank(r0) +
      "  →  after the mala " + after.toLocaleString("en-US") + " = " + shortRank(r1) +
      (cap > 0 ? "  ·  last video: " + shortRank(cap) : "");
  }
  /* After a video is saved: the next one starts where this one ended, plus a
     few hundred counts done off camera, with new bubbles. */
  function carryOn(c) {
    var end = c.start.total + c.count;
    st.journal = { total: end, rank: c.rankAfter || c.rank };
    st.rank = st.journal.rank;
    st.start = Object.assign({}, st.start, { total: end + 120 + Math.floor(Math.random() * 380) });
    st.seed = newSeed();
    save();
  }
  $("rankReset").addEventListener("click", function () {
    st.journal = null; st.seed = newSeed(); changed();
  });
  ["stToday", "stMala", "stTotal"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      st.start = { today: Math.round(num($("stToday").value, 0, 1e7, 0)), mala: Math.round(num($("stMala").value, 0, 1e7, 0)),
        total: Math.round(num($("stTotal").value, 0, 1e7, 0)) };
      changed(true);
    });
  });
  $("hold").addEventListener("input", function () { st.hold = num(this.value, 0, 10, 1.5); changed(true); });
  $("native").addEventListener("change", function () { st.native = this.checked; changed(); });
  $("congrats").addEventListener("change", function () { st.congrats = this.checked; changed(); });
  $("bubbles").addEventListener("change", function () { st.bubbles = this.checked; changed(); });
  $("sound").addEventListener("change", function () { st.sound = this.checked; changed(); });
  $("chime").addEventListener("change", function () { st.chime = this.checked; changed(); });
  $("music").addEventListener("change", function () { st.music = this.value; loadMusic(); changed(); });
  $("tapVol").addEventListener("input", function () {
    st.tapVol = Math.round(num(this.value, 0, 100, 70)); $("tapVolVal").textContent = st.tapVol + "%"; clickBuf = null; save();
  });
  $("musicVol").addEventListener("input", function () {
    st.musicVol = Math.round(num(this.value, 0, 100, 80)); $("musicVolVal").textContent = st.musicVol + "%"; save();
  });

  /* ---------- the voice on every count ----------
     For the first three names (the "3 videos" ones) the user uploads their
     own recording of the name; it is said once on every count, from the tap,
     with the music stepped back under it. Kept in this browser (IndexedDB),
     decoded at the export's rate and trimmed by ReelExport.prepVoice. */
  var VOICE_IDS = D.dhikr.slice(0, 3).map(function (d) { return d.id; });
  var voiceBufs = {}, voiceNames = {}, voiceDB = null;
  /* Voices shipped with the tool (user-supplied files, 2026-10-14 and
     2026-10-27): used for a name when nothing has been uploaded for it in
     this browser. */
  var BUILTIN_VOICE = {
    subhanallah: "assets/voice-subhanallah.mp3",
    alhamdulillah: "assets/voice-alhamdulillah.mp3",
    allahuakbar: "assets/voice-allahuakbar.mp3"
  };
  function loadBuiltinVoice(id) {
    if (!BUILTIN_VOICE[id]) return Promise.resolve(null);
    return fetch(BUILTIN_VOICE[id]).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.arrayBuffer(); })
      .then(function (data) { return decodeVoice(id, data); })
      .then(function (b) { voiceNames[id] = "built-in"; renderVoiceSlots(); if (id === st.dhikr) changed(true); return b; })
      .catch(function () { return null; });
  }
  function vdb() {
    if (voiceDB) return voiceDB;
    voiceDB = new Promise(function (res, rej) {
      try {
        var r = indexedDB.open("reelmaker-voice", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("voices"); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      } catch (e) { rej(e); }
    });
    return voiceDB;
  }
  function vstore(mode, fn) {
    return vdb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction("voices", mode), req = fn(tx.objectStore("voices"));
        tx.oncomplete = function () { res(req && req.result); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function decodeVoice(id, data) {
    var oc = new OfflineAudioContext(1, 1, ReelExport.SAMPLE_RATE);
    return new Promise(function (res, rej) { oc.decodeAudioData(data.slice(0), res, rej); })
      .then(function (buf) { voiceBufs[id] = ReelExport.prepVoice(buf); return voiceBufs[id]; });
  }
  function loadVoices() {
    VOICE_IDS.forEach(function (id) {
      vstore("readonly", function (s) { return s.get(id); }).then(function (rec) {
        if (!rec) return loadBuiltinVoice(id);
        voiceNames[id] = rec.name;
        return decodeVoice(id, rec.data).then(function () { renderVoiceSlots(); if (id === st.dhikr) changed(true); });
      }).catch(function () { loadBuiltinVoice(id); });
    });
  }
  function renderVoiceSlots() {
    var box = $("voiceSlots");
    box.innerHTML = "";
    VOICE_IDS.forEach(function (id) {
      var d = D.dhikr.find(function (x) { return x.id === id; });
      var row = document.createElement("div"); row.className = "row";
      var lab = document.createElement("small");
      lab.style.cssText = "flex:1 1 auto;color:var(--fg);font-size:13px";
      lab.textContent = d.t + (voiceBufs[id] ? "  ✓ " + (voiceNames[id] || "voice") : "  — no voice yet");
      var pick = document.createElement("label"); pick.className = "mini"; pick.style.cursor = "pointer";
      pick.textContent = voiceBufs[id] ? "Change" : "Upload";
      var inp = document.createElement("input"); inp.type = "file"; inp.accept = "audio/*"; inp.hidden = true;
      inp.addEventListener("change", function () {
        var f = inp.files && inp.files[0]; if (!f) return;
        f.arrayBuffer().then(function (data) {
          return decodeVoice(id, data).then(function () {
            voiceNames[id] = f.name;
            return vstore("readwrite", function (s) { return s.put({ name: f.name, data: data }, id); }).catch(function () {});
          });
        }).then(function () { renderVoiceSlots(); changed(true); })
          .catch(function () { status("Could not read this audio file — use mp3, m4a or wav.", true); });
      });
      pick.appendChild(inp);
      row.appendChild(lab); row.appendChild(pick);
      if (voiceBufs[id] && voiceNames[id] !== "built-in") {
        var del = document.createElement("button"); del.type = "button"; del.className = "mini"; del.textContent = "Remove";
        del.addEventListener("click", function () {
          delete voiceBufs[id]; delete voiceNames[id];
          vstore("readwrite", function (s) { return s.delete(id); }).catch(function () {});
          renderVoiceSlots(); changed(true);
          loadBuiltinVoice(id);
        });
        row.appendChild(del);
      }
      box.appendChild(row);
    });
  }
  function currentVoice() { return st.voiceOn !== false ? voiceBufs[st.dhikr] || null : null; }
  $("voiceOn").addEventListener("change", function () { st.voiceOn = this.checked; changed(); });
  $("voiceVol").addEventListener("input", function () {
    st.voiceVol = Math.round(num(this.value, 0, 150, 100)); $("voiceVolVal").textContent = st.voiceVol + "%"; save();
  });

  /* ---------- background music ----------
     Decoded once at the export's own rate (48 kHz) so the MP4 mix needs no
     resampling; the preview plays the same buffer. The track's first
     ReelExport.MUSIC_SKIP seconds are cut, in the preview and in the file. */
  var MUSIC = { nasheed: "assets/nasheed-where-you-are.mp3" };
  var musicBufs = {}, musicLoading = {};
  function loadMusic() {
    var id = st.music;
    if (!id || musicBufs[id] || musicLoading[id]) return musicLoading[id] || Promise.resolve(musicBufs[id] || null);
    musicLoading[id] = fetch(MUSIC[id]).then(function (r) { return r.arrayBuffer(); }).then(function (data) {
      var oc = new OfflineAudioContext(2, 1, ReelExport.SAMPLE_RATE);
      return new Promise(function (res, rej) { oc.decodeAudioData(data, res, rej); });
    }).then(function (buf) { musicBufs[id] = buf; delete musicLoading[id]; return buf; })
      .catch(function () { delete musicLoading[id]; return null; });
    return musicLoading[id];
  }

  /* ---------- building the reel ---------- */
  function cfg() {
    var d = D.dhikr.find(function (x) { return x.id === st.dhikr; }) || D.dhikr[0];
    var h = head();
    return {
      lang: st.lang, theme: st.theme, count: st.count, interval: st.interval, hold: st.hold, dhikr: d,
      header: { style: st.barStyle, logo: st.logo, domain: h.domain, headline: h.headline, cta: h.cta },
      layout: st.layout, cta: st.cta,
      bottomLines: st.bottom.split("\n"), rank: st.rank,
      native: !!(st.native && NATIVE_LANGS[st.lang]), congrats: st.congrats, bubbles: st.bubbles, start: st.start,
      seed: st.seed,
      follow: Object.assign(follow(), { day: st.dayOn ? dayNumber() : 0, style: st.fstyle || "site" })
    };
  }

  var BN = /[ঀ-৿]/, DEVA = /[ऀ-ॿ]/, AR = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
  function ensureFonts(c) {
    var need = Reel.textNeeds(c), all = need.ui + need.dev, jobs = [];
    [400, 500, 600, 700, 800].forEach(function (w) {
      jobs.push(document.fonts.load(w + " 24px Inter", need.ui));
      if (BN.test(all)) jobs.push(document.fonts.load(w + ' 24px "Noto Sans Bengali"', need.ui));
      if (DEVA.test(all)) jobs.push(document.fonts.load(w + ' 24px "Noto Sans Devanagari"', need.ui));
    });
    [500, 700].forEach(function (w) { jobs.push(document.fonts.load(w + " 24px Literata", need.digits)); });
    [400, 600, 700].forEach(function (w) {
      jobs.push(document.fonts.load(w + ' 24px "Noto Naskh Arabic"', need.dev + (AR.test(need.ui) ? need.ui : "") + need.digits));
    });
    return Promise.all(jobs).catch(function () { /* draw with what arrived */ });
  }

  function loadImg(src) {
    return new Promise(function (res, rej) {
      var i = new Image(); i.onload = function () { res(i); };
      i.onerror = function () { rej(new Error("Could not load " + src)); }; i.src = src;
    });
  }

  var canvas = $("cv"), reel = null, assets = null, buildSeq = 0, busy = false;
  var timer = 0;
  function changed(soft) {
    save();
    if (!soft) fill();
    clearTimeout(timer);
    timer = setTimeout(rebuild, soft ? 220 : 0);
  }

  async function rebuild() {
    if (!assets) return;
    var seq = ++buildSeq, c = cfg();
    await Promise.all([ensureFonts(c), applyRank(c)]);
    if (seq !== buildSeq) return;
    var keepT = reel ? previewT : null;
    reel = new Reel(canvas, c, assets);
    $("scrub").max = Math.round(reel.duration * 1000);
    previewT = keepT == null ? Math.min(reel.duration, reel.taps[Math.min(1, reel.taps.length - 1)] + 0.3) : Math.min(keepT, reel.duration);
    $("scrub").value = Math.round(previewT * 1000);
    $("meta").textContent = c.count + " counts × " + c.interval + "s = " + (c.count * c.interval).toFixed(1) + "s  ·  video " +
      reel.duration.toFixed(1) + "s  ·  1080×1920" + (window.ReelExport.supported ? " · 60fps" : " · real-time");
    if (!playing) reel.draw(previewT);
    $("caption").value = caption(reel);
  }

  /* A caption to paste under the reel: the same invitation, and the tags. */
  var TAGS = { subhanallah: "#subhanallah", alhamdulillah: "#alhamdulillah", allahuakbar: "#allahuakbar", astaghfirullah: "#astaghfirullah",
    lailahaillallah: "#lailahaillallah", salawat: "#salawat", hasbunallah: "#hasbunallah" };
  function caption(r) {
    var c = r.cfg, f = c.follow;
    var lines = [];
    var hook = r.followText(f.hook), domain = (f.domain || "").trim();
    lines.push((f.day ? r.followText(f.dayText) + " · " : "") + hook, "");
    lines.push("👉 " + r.followText(f.endSub) + (domain ? ": " + domain : ""), "🔗 " + r.followText(f.bio), "");
    lines.push(c.dhikr.n + " — " + c.dhikr.t, "",
      [TAGS[c.dhikr.id] || "", "#dhikr", "#tasbih", "#zikr", "#tasbihcounter", "#islam", "#muslim", "#tasbihcounts"].filter(Boolean).join(" "));
    return lines.join("\n");
  }

  /* ---------- preview ---------- */
  var playing = false, previewT = 0, playStart = 0, raf = 0, actx = null, clickBuf = null, sources = [];
  function stopSound() { sources.forEach(function (s) { try { s.stop(); } catch (e) { /* done */ } }); sources = []; }
  function startSound(from) {
    var vc = currentVoice();
    if (!st.sound && !st.music && st.chime === false && !vc) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      actx.resume();
      var mb = st.music && musicBufs[st.music];
      if (mb) {
        var ms = actx.createBufferSource(), mg = actx.createGain();
        ms.buffer = mb; mg.gain.value = st.musicVol / 100 * (vc ? ReelExport.VOICE_DUCK : 1);
        ms.connect(mg); mg.connect(actx.destination);
        ms.start(actx.currentTime, ReelExport.MUSIC_SKIP + from);
        sources.push(ms);
      }
      if (st.chime !== false && reel.chimeAt >= from) {
        var pcmB = ReelExport.chimeSamples(actx.sampleRate), bb = actx.createBuffer(1, pcmB.length, actx.sampleRate);
        bb.getChannelData(0).set(pcmB);
        var bs = actx.createBufferSource(); bs.buffer = bb; bs.connect(actx.destination);
        bs.start(actx.currentTime + (reel.chimeAt - from)); sources.push(bs);
      }
      if (vc) {
        var vb = actx.createBuffer(1, vc.length, ReelExport.SAMPLE_RATE);
        vb.getChannelData(0).set(vc);
        var vstep = reel.taps.length > 1 ? reel.taps[1] - reel.taps[0] : 1, vnow = actx.currentTime;
        reel.taps.forEach(function (t) {
          if (t < from) return;
          var vs = actx.createBufferSource(), vg = actx.createGain();
          vs.buffer = vb; vg.gain.value = (st.voiceVol == null ? 100 : st.voiceVol) / 100;
          vs.connect(vg); vg.connect(actx.destination);
          vs.start(vnow + (t - from)); vs.stop(vnow + (t - from) + vstep * 0.97); sources.push(vs);
        });
      }
      if (!st.sound) return;
      if (!clickBuf) {
        var pcm = ReelExport.clickSamples(actx.sampleRate), tk = st.tapVol / 100 / ReelExport.TAP_GAIN;
        for (var pi = 0; pi < pcm.length; pi++) pcm[pi] *= tk;
        clickBuf = actx.createBuffer(1, pcm.length, actx.sampleRate);
        clickBuf.getChannelData(0).set(pcm);
      }
      actx.resume();
      var now = actx.currentTime;
      reel.taps.forEach(function (t) {
        if (t < from) return;
        var s = actx.createBufferSource(); s.buffer = clickBuf; s.connect(actx.destination);
        s.start(now + (t - from)); sources.push(s);
      });
    } catch (e) { /* no audio */ }
  }
  function play() {
    if (!reel || busy) return;
    if (playing) { pause(); return; }
    if (previewT >= reel.duration - 0.05) previewT = 0;
    playing = true; $("play").textContent = "❚❚ Pause";
    playStart = performance.now() - previewT * 1000;
    startSound(previewT);
    (function tick() {
      if (!playing) return;
      previewT = (performance.now() - playStart) / 1000;
      if (previewT >= reel.duration) { previewT = reel.duration; reel.draw(previewT); pause(); return; }
      reel.draw(previewT);
      $("scrub").value = Math.round(previewT * 1000);
      raf = requestAnimationFrame(tick);
    })();
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf); stopSound();
    $("play").textContent = "▶ Preview";
  }
  $("play").addEventListener("click", play);
  $("scrub").addEventListener("input", function () {
    if (!reel) return;
    if (playing) pause();
    previewT = this.value / 1000; reel.draw(previewT);
  });

  /* ---------- export ---------- */
  var last = null, abort = null;
  function status(msg, err) { $("status").textContent = msg; $("status").classList.toggle("err", !!err); }
  function lock(on) {
    busy = on;
    document.querySelectorAll("#controls input, #controls select, #controls textarea, #controls button, #play, #scrub")
      .forEach(function (el) { el.disabled = on; });
  }
  function fileName(ext) {
    var c = cfg();
    return "tasbih-reel-" + c.lang + "-" + c.dhikr.id + "-" + c.count + "x" + String(c.interval).replace(".", "_") + "s." + (ext || "mp4");
  }
  function download() {
    if (!last) return;
    var a = document.createElement("a");
    a.href = URL.createObjectURL(last.blob); a.download = last.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  function bar(p) { $("progress").firstElementChild.style.width = (p * 100).toFixed(1) + "%"; }

  /* One video from the current settings: built, saved, and the next one set
     to carry on from it (rank, total, new bubbles). */
  async function exportOne(onProgress) {
    clearTimeout(timer);
    await rebuild();
    var c = reel.cfg;
    var musicBuf = st.music ? await loadMusic() : null;
    var out = await ReelExport.run(reel, { master: !!st.exportMaster, sound: st.sound, tapVol: st.tapVol / 100, chime: st.chime !== false, voice: currentVoice(), voiceVol: (st.voiceVol == null ? 100 : st.voiceVol) / 100, music: musicBuf, musicVol: st.musicVol / 100, signal: abort.signal }, onProgress);
    out.name = fileName(out.ext);
    last = out;
    download();
    carryOn(c);
    return out;
  }

  /* names: null for the selected one, or a list of ids — one click, many videos. */
  async function run(btn, label, names) {
    if (busy) { if (abort) abort.abort(); return; }
    if (!reel) return;
    pause();
    lock(true);
    $("make").disabled = $("makeAll").disabled = true;
    btn.disabled = false; btn.textContent = "■ Stop";
    $("done").classList.remove("on");
    $("progress").classList.add("on");
    abort = new AbortController();
    var t0 = performance.now(), keep = st.dhikr, list = names || [st.dhikr], made = 0;
    try {
      for (var k = 0; k < list.length; k++) {
        st.dhikr = list[k];
        status((list.length > 1 ? "Video " + (k + 1) + "/" + list.length + " is being made…" : "Making the video…") +
          (ReelExport.supported ? "" : " (real time, keep this tab open)"));
        await exportOne(function (p) { bar((k + p) / list.length); });
        made++;
      }
      var secs = ((performance.now() - t0) / 1000).toFixed(1);
      var mb = (last.blob.size / 1048576).toFixed(1);
      status("Done ✓  " + (made > 1 ? made + " videos downloaded" : mb + " MB · " + last.fps + "fps" + (last.mode ? " · " + last.mode : "")) +
        ((st.sound || st.music || currentVoice()) && !last.audio ? " · sound not supported here" : "") + " · made in " + secs + "s");
      $("done").classList.add("on");
      $("share").style.display = navigator.canShare && navigator.canShare({ files: [new File([last.blob], last.name, { type: last.blob.type })] }) ? "" : "none";
    } catch (e) {
      if (e && e.name === "AbortError") status("Stopped." + (made ? " " + made + " video(s) downloaded." : ""));
      else { status("Error: " + (e && e.message ? e.message : e), true); console.error(e); }
    } finally {
      st.dhikr = keep;
      lock(false);
      $("make").disabled = $("makeAll").disabled = false;
      btn.textContent = label;
      $("progress").classList.remove("on");
      bar(0);
      abort = null;
      changed();
    }
  }
  /* One click: the first three names, one after another, each carrying on
     from the last. */
  var BATCH = D.dhikr.slice(0, 3).map(function (d) { return d.id; });
  var makeAllLabel = $("makeAll").textContent;
  $("batchNames").textContent = "1 click = " + D.dhikr.slice(0, 3).map(function (d) { return d.t; }).join(" · ");
  $("make").addEventListener("click", function () { run(this, "⬇ Make video", null); });
  $("makeAll").addEventListener("click", function () { run(this, makeAllLabel, BATCH); });
  $("download").addEventListener("click", download);
  /* The cover: the film's first frame (the hook, the name, 0 / N) as a JPG,
     to set as the reel's cover so the grid reads as one series. */
  $("cover").addEventListener("click", function () {
    if (!reel || busy) return;
    pause();
    reel.draw(0);
    canvas.toBlob(function (b) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = fileName("jpg").replace("tasbih-reel-", "tasbih-cover-");
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      reel.draw(previewT);
    }, "image/jpeg", 0.92);
  });
  $("share").addEventListener("click", function () {
    if (!last) return;
    navigator.share({ files: [new File([last.blob], last.name, { type: last.blob.type })] }).catch(function () { /* cancelled */ });
  });

  /* ---------- start ---------- */
  fill();
  loadMusic();
  loadVoices();
  status("Loading…");
  var FILES = { wood: "bead-wood.webp", jade: "bead-jade.webp", onyx: "bead-onyx.webp", jadeLit: "bead-jade-lit.webp",
    tail: "tail.webp", tailLit: "tail-lit.webp", logo: "logo-dark-v2.png", logoInk: "logo-light-v2.png" };
  var names = Object.keys(FILES);
  Promise.all(names.map(function (n) { return loadImg("assets/" + FILES[n]); }))
    .then(function (imgs) {
      assets = {};
      names.forEach(function (n, i) { assets[n] = imgs[i]; });
      return rebuild();
    })
    .then(function () { status(""); })
    .catch(function (e) { status("Error: " + e.message, true); });
})();

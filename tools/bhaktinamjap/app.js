/* The control panel: settings in, a live preview and an MP4 out. */
(function () {
  "use strict";

  var D = window.REEL_DATA;
  var LINK_IN_BIO = { en: "Link in bio" };
  var NATIVE_LANGS = {};
  var KEY = "namjapreel.v1";

  function $(id) { return document.getElementById(id); }

  /* Chant recordings (user's own files, 2026-10-15). With "Count speed =
     audio" a count falls exactly when a naam is sung: assets/naam/marks.json
     holds, per recording, the seconds of every naam (found by
     reel-autopost/find-naam.mjs, or marked by ear in its panel). */
  var TRACKS = {
    /* step = seconds per count for this recording, set by the user (2026-10-15) */
    "radha-main":   { label: "Shri Radha (main)",   file: "assets/naam/radha-main.mp3",       step: 0.7 },
    "radha-second": { label: "Shri Radha (second)", file: "assets/naam/radha-second.mp3",     step: 0.75 },
    "sitaram":      { label: "Sita Ram",            file: "assets/naam/sitaram.mp3",          step: 0.55 },
    "om-namah":     { label: "Om Namah Shivaya",    file: "assets/naam/om-namah-shivaya.mp3", step: 0.9 }
  };
  var marksReady = fetch("assets/naam/marks.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (m) { Object.keys(m).forEach(function (id) { if (TRACKS[id] && m[id].length > 1) TRACKS[id].marks = m[id]; }); })
    .catch(function () { /* no marks: counts keep their own speed */ });
  /* "Auto": the name's own recording. */
  var NAME_TRACK = { shriradha: "radha-main", radha: "radha-main", sitaram: "sitaram", omnamah: "om-namah" };
  function naamTrack() {
    var id = st.naamAudio === "auto" ? NAME_TRACK[st.dhikr] : st.naamAudio;
    return id && TRACKS[id] ? Object.assign({ id: id, marks: [] }, TRACKS[id]) : null;
  }
  function defaultHead(lang) { return { domain: "bhaktinamjap.com", headline: "Online Nam Jap Counter", cta: LINK_IN_BIO[lang] }; }
  function head() { return Object.assign(defaultHead(st.lang), st.head[st.lang] || {}); }

  /* The defaults read like a real account part-way through its day: four
     malas already banked, a long-running total and a rank to match. */
  var st = {
    lang: "en", dhikr: "radha", count: 108, countCustom: "", interval: 0.5, speedCustom: "",
    theme: "light", barStyle: "saffron", logo: true,
    head: {}, bottom: "", rank: 48600, start: { today: 324, mala: 3, total: 25920 }, hold: 1.5,
    native: false, congrats: true, sound: false, bubbles: true,
    layout: "header", cta: true, rankLive: true,
    naamAudio: "auto", naamSync: true, naamVol: 100
  };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* defaults */ }
  /* st.seed: this film's bubbles, new after every video. st.journal: where the
     last video ended ({ total, rank }), so the next one carries on from it. */
  function newSeed() { return 1 + Math.floor(Math.random() * 1e9); }
  if (!st.seed) st.seed = newSeed();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private window */ } }

  /* ---------- the form ---------- */
  /* One language: the site's English labels. */
  st.lang = "en";
  D.dhikr.forEach(function (d) {
    var o = document.createElement("option"); o.value = d.id; o.textContent = d.t + "  —  " + d.n; $("dhikr").appendChild(o);
  });
  Object.keys(TRACKS).forEach(function (id) {
    var o = document.createElement("option"); o.value = id; o.textContent = TRACKS[id].label; $("naamAudio").appendChild(o);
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
    $("ctaRow").style.display = st.layout === "card" ? "" : "none";
    $("bottomField").style.display = st.layout === "card" ? "none" : "";
    $("bottomText").value = st.bottom;
    $("rank").value = st.rank;
    $("rankLive").checked = st.rankLive;
    $("rank").disabled = st.rankLive;
    $("stToday").value = st.start.today; $("stMala").value = st.start.mala; $("stTotal").value = st.start.total;
    $("hold").value = st.hold;
    $("congrats").checked = st.congrats;
    $("bubbles").checked = st.bubbles;
    $("sound").checked = st.sound;
    var tr = naamTrack();
    $("naamAudio").value = st.naamAudio;
    $("naamSync").checked = st.naamSync;
    $("naamVol").value = st.naamVol; $("naamVolVal").textContent = st.naamVol + "%";
    $("naamSync").disabled = $("naamVol").disabled = !tr;
    $("naamInfo").textContent = tr ? tr.label + " · " + tr.step + "s per count, audio repeats" + (st.naamSync ? " — this is used instead of the Speed below." : " — turn on 'Count speed = audio' to play the audio.")
      : st.naamAudio === "auto" ? "No audio for this name." : "";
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
  $("dhikr").addEventListener("change", function () { st.dhikr = this.value; changed(); });
  ["hDomain", "hHeadline", "hCta"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      st.head[st.lang] = { domain: $("hDomain").value, headline: $("hHeadline").value, cta: $("hCta").value };
      changed(true);
    });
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
     The board's own standing for a total, read from bhaktinamjap.com without
     writing anything (GET /api/rank/?total=N). Two lookups per film: the
     total before the mala, and the total after it, so the rank moves in the
     reel exactly as it would on the site. Cached per total. */
  var RANK_BASES = (location.hostname === "localhost" ? ["http://localhost:3002"] : []).concat(["https://bhaktinamjap.com"]);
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
  $("congrats").addEventListener("change", function () { st.congrats = this.checked; changed(); });
  $("bubbles").addEventListener("change", function () { st.bubbles = this.checked; changed(); });
  $("sound").addEventListener("change", function () { st.sound = this.checked; changed(); });
  $("naamAudio").addEventListener("change", function () { st.naamAudio = this.value; changed(); });
  $("naamSync").addEventListener("change", function () { st.naamSync = this.checked; changed(); });
  $("naamVol").addEventListener("input", function () { st.naamVol = Number(this.value); $("naamVolVal").textContent = st.naamVol + "%"; save(); });

  /* ---------- building the reel ---------- */
  /* With a naam recording the counts run at its own speed (naamPlan). */
  function naamTaps() {
    var tr = naamTrack();
    return tr && st.naamSync ? ReelExport.naamPlan(tr.marks, st.count, tr.step).taps : null;
  }
  function interval() {
    var tr = naamTrack();
    return tr && st.naamSync ? tr.step : st.interval;
  }
  function cfg() {
    var d = D.dhikr.find(function (x) { return x.id === st.dhikr; }) || D.dhikr[0];
    var h = head();
    return {
      lang: st.lang, theme: st.theme, count: st.count, interval: interval(), taps: naamTaps(), hold: st.hold, dhikr: d,
      header: { style: st.barStyle, logo: st.logo, domain: h.domain, headline: h.headline, cta: h.cta },
      layout: st.layout, cta: st.cta,
      bottomLines: st.bottom.split("\n"), rank: st.rank,
      native: !!(st.native && NATIVE_LANGS[st.lang]), congrats: st.congrats, bubbles: st.bubbles, start: st.start,
      seed: st.seed
    };
  }

  function ensureFonts(c) {
    var need = Reel.textNeeds(c), jobs = [];
    [400, 500, 600, 700, 800].forEach(function (w) {
      jobs.push(document.fonts.load(w + " 24px Inter", need.ui));
      jobs.push(document.fonts.load(w + ' 24px "Noto Sans Devanagari"', need.dev + need.ui));
    });
    [500, 700].forEach(function (w) { jobs.push(document.fonts.load(w + " 24px Literata", need.digits)); });
    jobs.push(document.fonts.load('400 24px "Tiro Devanagari Hindi"', need.dev + need.digits));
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
  }

  /* ---------- preview ---------- */
  var playing = false, previewT = 0, playStart = 0, raf = 0, actx = null, clickBuf = null, sources = [];
  function stopSound() { sources.forEach(function (s) { try { s.stop(); } catch (e) { /* done */ } }); sources = []; }
  /* Decoded chant recordings, per sample rate. */
  var naamBufs = {};
  function loadNaam(tr, ctx) {
    var key = tr.id + "@" + ctx.sampleRate;
    return naamBufs[key] || (naamBufs[key] = fetch(tr.file).then(function (r) {
      if (!r.ok) throw new Error("Naam audio missing: " + tr.file);
      return r.arrayBuffer();
    }).then(function (b) { return ctx.decodeAudioData(b); }).catch(function (e) { delete naamBufs[key]; throw e; }));
  }
  function naamOpts(buf, tr) { return { buf: buf, marks: tr.marks, step: tr.step, vol: st.naamVol / 100 }; }
  function startNaam(from) {
    var tr = naamTrack();
    if (!tr || !st.naamSync) return;
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    var at = actx.currentTime, seq = playSeq;
    loadNaam(tr, actx).then(function (buf) {
      if (!playing || seq !== playSeq) return;
      /* same plan as the export: from plan.start, the whole file repeating */
      var plan = ReelExport.naamPlan(tr.marks, st.count, tr.step);
      var s = actx.createBufferSource(), g = actx.createGain();
      s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = buf.duration;
      g.gain.value = st.naamVol / 100;
      s.connect(g); g.connect(actx.destination);
      var t = from + (actx.currentTime - at);
      s.start(actx.currentTime, (plan.start + t) % buf.duration);
      sources.push(s);
    }).catch(function () { /* preview without it */ });
  }
  var playSeq = 0;
  function startSound(from) {
    playSeq++;
    startNaam(from);
    if (!st.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (!clickBuf) {
        var pcm = ReelExport.clickSamples(actx.sampleRate);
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
    return "namjap-reel-" + c.dhikr.id + "-" + c.count + "x" + String(c.interval).replace(".", "_") + "s." + (ext || "mp4");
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
    var tr = naamTrack(), naam = null;
    if (tr && st.naamSync) {
      var dec = new OfflineAudioContext(2, 1, ReelExport.SAMPLE_RATE);
      naam = naamOpts(await loadNaam(tr, dec), tr);
    }
    var out = await ReelExport.run(reel, { master: !!st.exportMaster, sound: st.sound, naam: naam, signal: abort.signal }, onProgress);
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
        (st.sound && !last.audio ? " · sound not supported here" : "") + " · made in " + secs + "s");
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
  /* One click: Shri Radha, Sita Ram and Om Namah Shivaya, one after another,
     each carrying on from the last. */
  var BATCH = ["shriradha", "sitaram", "omnamah"];
  var makeAllLabel = $("makeAll").textContent;
  $("batchNames").textContent = "1 click = " + BATCH.map(function (id) { return D.dhikr.find(function (d) { return d.id === id; }).t; }).join(" · ");
  $("make").addEventListener("click", function () { run(this, "⬇ Make video", null); });
  $("makeAll").addEventListener("click", function () { run(this, makeAllLabel, BATCH); });
  $("download").addEventListener("click", download);
  $("share").addEventListener("click", function () {
    if (!last) return;
    navigator.share({ files: [new File([last.blob], last.name, { type: last.blob.type })] }).catch(function () { /* cancelled */ });
  });

  /* ---------- start ---------- */
  fill();
  status("Loading…");
  var FILES = { sandal: "bead-sandal.webp", rudra: "bead-rudra.webp", sandalDim: "bead-sandal-dim.webp", rudraLit: "bead-rudra-lit.webp",
    tail: "tail.webp", tailLit: "tail-lit.webp", logo: "logo-dark-v2.png" };
  var names = Object.keys(FILES);
  Promise.all(names.map(function (n) { return loadImg("assets/" + FILES[n]); }).concat([marksReady]))
    .then(function (imgs) {
      assets = {};
      names.forEach(function (n, i) { assets[n] = imgs[i]; });
      fill(); /* the naam marks are in now */
      return rebuild();
    })
    .then(function () { status(""); })
    .catch(function (e) { status("Error: " + e.message, true); });
})();

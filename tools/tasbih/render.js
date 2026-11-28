/*
 * Tasbih reel renderer.
 *
 * Draws one frame of the reel at any moment t, onto a 1080x1920 canvas. Every
 * frame is a pure function of t and the settings, so the export can step
 * through time at an exact 60 fps however slow the device is: nothing is
 * screen-recorded and no frame can be dropped.
 *
 * The card is the site's mobile counter, redrawn. Every box, colour and font
 * size below was measured off tasbihcounts.com at a 412px phone width
 * (getBoundingClientRect / getComputedStyle, 2026-10-10), in the card's own
 * CSS pixels: the card is 396 x 788 and is scaled into the middle band.
 */
(function () {
  "use strict";

  var W = 1080, H = 1920;
  /* The stats, controls and modes sit DY lower than on the site, so the tassel
     clears the TODAY label instead of brushing it. */
  var DY = 14;
  var CARD_W = 396, CARD_H = 788 + DY;
  /* Top to bottom: the 15% header, the card band, a 10% foot. The 5% clear
     strip above the header was taken out (2026-10-10); the card keeps the size
     it had in a 70% band and is centred in the 75% it has now. */
  var TOP_CLEAR = 0, HEAD_END = 0.15, FOOT_START = 0.90, CARD_BAND = 0.70;

  /* The site's two themes (counter.css §1 Light, §2 Heritage), checked against
     getComputedStyle on the live page. */
  var THEMES = {
    light: {
      bg: "#faf8f4", surface: "#ffffff", sunken: "#f1ece4",
      fg: "#1b1a17", muted: "#57514a", subtle: "#6f6961", onAccent: "#ffffff",
      accent: "#17705e", accentHover: "#135c4d", accentInk: "#135c4d",
      accentSoft: "#e6f0ec", accentLine: "#bcd6cd",
      warm: "#b9713a", border: "#e8e1d6", gold: "#d4a017",
      digit: "#202b25", /* color-mix(in oklab, --fg 78%, --accent) */
      beadShade: "74,63,42", glow: "23,112,94",
      shadowSm: "rgba(27,26,23,.05)", shadowCard: "rgba(27,26,23,.07)",
      bead: "wood", beadOn: "jade", tail: "tail"
    },
    heritage: {
      bg: "#0a1f1a", surface: "#0f2a23", sunken: "#0a221c",
      fg: "#f4efe3", muted: "#a9bdb4", subtle: "#8fa79b", onAccent: "#06201a",
      accent: "#d8c9a8", accentHover: "#e6dabd", accentInk: "#d8c9a8",
      accentSoft: "#123029", accentLine: "#2c4d43",
      warm: "#c79a5b", border: "#1c3d34", gold: "#d4a017",
      digit: "#eee7d6",
      beadShade: "0,0,0", glow: "216,201,168",
      shadowSm: "rgba(0,0,0,.5)", shadowCard: "rgba(0,0,0,.45)",
      bead: "onyx", beadOn: "jadeLit", tail: "tailLit"
    }
  };
  var K = THEMES.light;
  var CTA_SECONDS = 2;
  var FOLLOW_END_SECONDS = 2.5;
  /* Follow-along beads: diameter and pitch on the 1080 frame. */
  var FB_D = 136, FB_PITCH = 142;
  /* The tap feedback (the ring's ripple, the button's press) — off in the reels. */
  var TAP_EFFECT = false;

  var F_UI = '"Inter","Noto Sans Bengali","Noto Sans Devanagari","Noto Naskh Arabic",system-ui,sans-serif';
  var F_DISPLAY = '"Literata","Noto Sans Bengali","Noto Sans Devanagari","Noto Naskh Arabic",Georgia,serif';
  var F_DEV = '"Noto Naskh Arabic","Inter",serif';

  var RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
  var NATIVE = { ar: "٠١٢٣٤٥٦٧٨٩", ur: "۰۱۲۳۴۵۶۷۸۹", bn: "০১২৩৪৫৬৭৮৯", hi: "०१२३४५६७८९" };
  var INTL = { en: "en-US", ar: "ar", id: "id-ID", ur: "ur-PK", tr: "tr-TR", bn: "bn-BD", ms: "ms-MY",
    fr: "fr-FR", de: "de-DE", ru: "ru-RU", hi: "hi-IN", es: "es-ES" };

  /* Icon paths, straight from the counter markup (24-unit viewBox). */
  var P = {
    full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
    undo: "M9 14L4 9l5-5M4 9h9a6 6 0 010 12h-3",
    target: "M12 4a8 8 0 100 16 8 8 0 000-16zm0 5a3 3 0 100 6 3 3 0 000-6z",
    reset: "M4 4v6h6M20 20v-6h-6M20 9A8 8 0 006 5.3M4 15a8 8 0 0014 3.7",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    chevron: "M8 10l4 4 4-4",
    crown: "M3 7.4l5 3.3 4-6.2 4 6.2 5-3.3-1.7 9.9a1 1 0 01-1 .8H5.7a1 1 0 01-1-.8L3 7.4z",
    crescent: "M34 6a13 13 0 100 24 10.4 10.4 0 010-24z",
    star: "M45.6 12.4l1.3 3 3.2.5-2.3 2.3.6 3.2-2.8-1.6-2.9 1.6.6-3.2-2.3-2.3 3.2-.5z",
    link: "M10 14a4.5 4.5 0 006.4 0l3.2-3.2a4.5 4.5 0 00-6.4-6.4l-1.1 1.1M14 10a4.5 4.5 0 00-6.4 0l-3.2 3.2a4.5 4.5 0 006.4 6.4l1.1-1.1",
    arrow: "M7 17L17 7M9 7h8v8",
    down: "M12 4v15M6 13l6 6 6-6"
  };
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  var paths = {};
  function path(name) { return paths[name] || (paths[name] = new Path2D(P[name])); }

  /* ---------- easing ---------- */
  function bezier(x1, y1, x2, y2) {
    function a(p1, p2) { return 1 - 3 * p2 + 3 * p1; }
    function b(p1, p2) { return 3 * p2 - 6 * p1; }
    function c(p1) { return 3 * p1; }
    function at(t, p1, p2) { return ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t; }
    function slope(t, p1, p2) { return 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var d = at(t, x1, x2) - x, s = slope(t, x1, x2);
        if (Math.abs(d) < 1e-5) break;
        if (Math.abs(s) < 1e-6) break;
        t -= d / s;
      }
      t = Math.min(1, Math.max(0, t));
      return at(t, y1, y2);
    };
  }
  var easeOut = bezier(0.16, 1, 0.3, 1);       /* --ease-brand-out */
  var easeInOut = bezier(0.42, 0, 0.58, 1);    /* ease-in-out */
  var easeBubble = bezier(0.22, 0.8, 0.3, 1);

  /* A CSS keyframe track: the timing function applies to each segment. */
  function track(frames, p, ease) {
    if (p <= frames[0][0]) return frames[0][1];
    for (var i = 1; i < frames.length; i++) {
      if (p <= frames[i][0]) {
        var a = frames[i - 1], b = frames[i];
        var k = ease((p - a[0]) / (b[0] - a[0]));
        return a[1] + (b[1] - a[1]) * k;
      }
    }
    return frames[frames.length - 1][1];
  }

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- drawing helpers ---------- */
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* A CSS linear-gradient(<deg>) over a box. */
  function cssGradient(ctx, x, y, w, h, deg, stops) {
    var a = deg * Math.PI / 180, sx = Math.sin(a), sy = -Math.cos(a);
    var len = Math.abs(w * sx) + Math.abs(h * sy);
    var cx = x + w / 2, cy = y + h / 2;
    var g = ctx.createLinearGradient(cx - sx * len / 2, cy - sy * len / 2, cx + sx * len / 2, cy + sy * len / 2);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  /* box-shadow with spread, under the current transform. Canvas shadows are
     in device pixels and have no spread, so the shape is drawn far off-canvas,
     shrunk by the spread, and only its shadow lands. */
  function boxShadow(ctx, sc, shape, ox, oy, blur, spread, color) {
    ctx.save();
    var m = ctx.getTransform();
    var off = 4000;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * sc;
    ctx.shadowOffsetX = ox * sc + off * m.a;
    ctx.shadowOffsetY = oy * sc + off * m.b;
    ctx.translate(-off, 0);
    shape(spread);
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.restore();
  }

  var metricsCache = {};
  function fontMetrics(ctx, font) {
    var m = metricsCache[font];
    if (m) return m;
    ctx.save();
    ctx.font = font;
    var t = ctx.measureText("Hg");
    var asc = t.fontBoundingBoxAscent, desc = t.fontBoundingBoxDescent;
    if (!(asc > 0)) { asc = t.actualBoundingBoxAscent * 1.25; desc = t.actualBoundingBoxDescent * 1.6 + 1; }
    ctx.restore();
    return (metricsCache[font] = { asc: asc, desc: desc });
  }

  var hasLetterSpacing = (function () {
    try { return "letterSpacing" in document.createElement("canvas").getContext("2d"); } catch (e) { return false; }
  })();

  function fontStr(weight, size, family) { return weight + " " + size.toFixed(2) + "px " + family; }

  function measure(ctx, str, font, ls) {
    ctx.font = font;
    var rtl = RTL_RE.test(str);
    if (!ls || rtl) return ctx.measureText(str).width;
    if (hasLetterSpacing) {
      ctx.letterSpacing = ls + "px";
      var w = ctx.measureText(str).width;
      ctx.letterSpacing = "0px";
      return w;
    }
    var sum = 0;
    for (var i = 0; i < str.length; i++) sum += ctx.measureText(str[i]).width + ls;
    return sum;
  }

  function ellipsize(ctx, str, font, ls, maxW) {
    if (measure(ctx, str, font, ls) <= maxW) return str;
    var s = str;
    while (s.length > 1 && measure(ctx, s + "…", font, ls) > maxW) s = s.slice(0, -1);
    return s.replace(/\s+$/, "") + "…";
  }

  /*
   * Text set in a CSS line box: `top` and `h` are the line box, and the glyphs
   * sit where CSS would put them (the font's content area centred in it).
   * Shrinks to `maxW` down to `minScale`, then ends in an ellipsis.
   */
  function text(ctx, str, o) {
    if (str == null || str === "") return 0;
    str = String(str);
    var size = o.size, ls = o.ls || 0, family = o.family || F_UI, weight = o.weight || 400;
    var font = fontStr(weight, size, family);
    var w = measure(ctx, str, font, ls);
    if (o.maxW && w > o.maxW) {
      var scale = Math.max(o.minScale == null ? 0.72 : o.minScale, o.maxW / w);
      size = size * scale; ls = ls * scale;
      font = fontStr(weight, size, family);
      str = ellipsize(ctx, str, font, ls, o.maxW);
      w = measure(ctx, str, font, ls);
    }
    var m = fontMetrics(ctx, font);
    var h = o.h == null ? (m.asc + m.desc) : o.h;
    var baseline = o.top + (h - (m.asc + m.desc)) / 2 + m.asc;
    var rtl = RTL_RE.test(str);
    var align = o.align || "left";
    var left = align === "center" ? o.x - w / 2 : align === "right" ? o.x - w : o.x;

    ctx.font = font;
    ctx.fillStyle = typeof o.color === "function" ? o.color(left, o.top, w, h) : (o.color || K.fg);
    ctx.textBaseline = "alphabetic";
    if (rtl) {
      ctx.direction = "rtl"; ctx.textAlign = "right";
      ctx.fillText(str, left + w, baseline);
      ctx.direction = "ltr";
    } else {
      ctx.direction = "ltr"; ctx.textAlign = "left";
      if (ls && hasLetterSpacing) {
        ctx.letterSpacing = ls + "px";
        ctx.fillText(str, left, baseline);
        ctx.letterSpacing = "0px";
      } else if (ls) {
        var x = left;
        for (var i = 0; i < str.length; i++) { ctx.fillText(str[i], x, baseline); x += ctx.measureText(str[i]).width + ls; }
      } else {
        ctx.fillText(str, left, baseline);
      }
    }
    return w;
  }

  function strokeIcon(ctx, name, x, y, size, color, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1.7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path(name));
    ctx.restore();
  }

  /* ---------- the reel ---------- */

  /* The rank as the counter prints it: shortened past four digits, in the
     language's own short form (12.3K, 12,3 rb, 12.3 ألف …). */
  function rankText(n, digits, lang) {
    if (!(n > 0)) return "—";
    n = Math.round(n);
    if (n < 10000) return "#" + digits(String(n));
    var fd = n < 100000 || (n >= 1000000 && n < 10000000) ? 1 : 0, s;
    try {
      s = new Intl.NumberFormat((INTL[lang] || "en-US") + "-u-nu-latn",
        { notation: "compact", maximumFractionDigits: fd }).format(n);
    } catch (e) {
      s = n < 100000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K"
        : n < 1000000 ? Math.round(n / 1000) + "K"
        : n < 10000000 ? (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M"
        : Math.round(n / 1000000) + "M";
    }
    return "#" + digits(s);
  }

  /**
   * cfg: { lang, theme, count, interval, hold, dhikr:{n,t},
   *        header:{style, logo, domain, headline, cta}, bottomLines[],
   *        rank, native, congrats, bubbles, start:{today,total,mala} }
   * assets: decoded images by name (wood, jade, onyx, jadeLit, tail, tailLit, logo).
   */
  function Reel(canvas, cfg, assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cfg = cfg;
    this.assets = assets;
    this.K = THEMES[cfg.theme] || THEMES.light;
    this.S = window.REEL_DATA.strings[cfg.lang];
    this.hero = window.REEL_DATA.hero[cfg.lang];
    this.rtl = cfg.lang === "ar" || cfg.lang === "ur";

    /* The name in the page language, as the counter shows it since 2026-10-12:
       Arabic and Urdu read the Arabic itself, Hindi/Bengali/Russian/Turkish/
       Indonesian/Malay their own spelling, the rest the shared Latin name. The
       English name rides under it in the name bar wherever the two differ. */
    var dd = cfg.dhikr, RD = window.REEL_DATA;
    this.lt = (RD.arabicScript || []).indexOf(cfg.lang) > -1 && dd.n ? dd.n
      : ((RD.nameLabels || {})[cfg.lang] || {})[dd.id] || dd.t;
    this.same = this.lt === dd.n;
    this.en = this.lt.toLowerCase() !== dd.t.toLowerCase() ? dd.t : "";

    var top = H * HEAD_END, band = H * (FOOT_START - HEAD_END);
    var pad = 14;
    this.sc = Math.min((H * CARD_BAND - pad * 2) / CARD_H, (W - 48) / CARD_W);
    this.ox = (W - CARD_W * this.sc) / 2;
    this.oy = top + (band - CARD_H * this.sc) / 2;

    this.taps = [];
    for (var i = 1; i <= cfg.count; i++) this.taps.push(i * cfg.interval);
    this.lastTap = cfg.count * cfg.interval;
    /* The finished tasbih's bell rings with the last bead. */
    this.chimeAt = this.lastTap;

    /* "Full screen card": no header or foot, the card alone, as large as the
       9:16 frame allows without cropping. Its film can end on a 2-second call
       to action carrying the header's own text, full screen. */
    this.full = cfg.layout === "card";
    if (this.full) {
      var fp = 36;
      this.sc = Math.min((H - fp * 2) / CARD_H, (W - 40) / CARD_W);
      this.ox = (W - CARD_W * this.sc) / 2;
      this.oy = (H - CARD_H * this.sc) / 2;
    }
    /* "Follow-along": no phone UI at all. Black, the name large, a giant
       count and a string of big beads that slides one bead per count, so a
       viewer can count along; it ends on an invitation to comment. */
    this.follow = cfg.layout === "follow";
    /* "Website ring": the website's own bead ring, large and alone on the
       page, the name above it and a line under it that keeps the viewer
       counting; it ends on the way to the website. */
    this.ring = cfg.layout === "ring";
    /* A sub-reel can be told where its card goes (the ring layout crops it). */
    if (cfg.cardFit) { this.sc = cfg.cardFit.sc; this.ox = cfg.cardFit.ox; this.oy = cfg.cardFit.oy; }
    this.cta = (this.full || this.follow || this.ring) && cfg.cta !== false;
    this.ctaAt = this.lastTap + cfg.hold;
    this.duration = this.ctaAt + (this.cta ? (this.follow || this.ring ? FOLLOW_END_SECONDS : CTA_SECONDS) : 0);

    /* A finished mala is synced at once on the site, and the rank moves with
       it: the same here, a moment after the last bead. */
    var r = Math.round(cfg.rank || 0);
    this.rank0 = r > 0 ? r : 0;
    /* With the live rank (cfg.rankAfter: the board's standing for the total
       after this mala) the move is the real one; without it, a small step up. */
    var ra = Math.round(cfg.rankAfter || 0);
    this.rank1 = ra > 0 ? ra : r > 1 ? Math.max(1, Math.round(r - Math.max(1, r * 0.012))) : this.rank0;
    this.rankAt = this.lastTap + 0.35;

    this.n = cfg.count <= 60 ? Math.max(cfg.count, 1) : (cfg.count % 56 === 0 ? 56 : cfg.count % 50 === 0 ? 50 : 54);
    this.planBubbles();
    this.build();
  }

  Reel.prototype.digits = function (s) {
    var d = this.cfg.native && NATIVE[this.cfg.lang];
    s = String(s);
    return d ? s.replace(/[0-9]/g, function (x) { return d.charAt(+x); }) : s;
  };

  /* Numbers as the counter prints them: grouped the language's way. */
  Reel.prototype.fmt = function (n) {
    var v = Math.round(Number(n) || 0), s;
    try { s = v.toLocaleString(INTL[this.cfg.lang] + "-u-nu-latn"); } catch (e) { s = String(v); }
    return this.digits(s);
  };

  /* Mirror a box for Arabic and Urdu, as the site's dir="rtl" does. */
  Reel.prototype.mx = function (x, w) { return this.rtl ? CARD_W - x - w : x; };

  Reel.prototype.toCard = function (ctx) { ctx.setTransform(this.sc, 0, 0, this.sc, this.ox, this.oy); };

  Reel.prototype.layer = function () {
    var c = document.createElement("canvas");
    c.width = W; c.height = H;
    return c;
  };

  /* The bubbles' random sides and drifts, from the film's seed (cfg.seed, new for
     every video so no two reels look alike), so the preview and
     the export are the same film. Same rules as bubble() in the engine. */
  Reel.prototype.planBubbles = function () {
    var r = rng((this.cfg.seed | 0) + 7919 + this.cfg.count * 31 + Math.round(this.cfg.interval * 1000));
    var list = [];
    for (var k = 0; k < this.taps.length; k++) {
      var t0 = this.taps[k];
      var live = list.filter(function (b) { return !b.cut && t0 - b.t0 < 2.4; });
      if (live.length > 3) live[0].cut = t0;
      var count = k + 1;
      var dv = this.same || count % 2 === 0;
      var side = r() < 0.5 ? -1 : 1;
      var lg = r() < 0.3;
      var room = Math.max(26, 206 - 14 - 110);
      var startX = 34 + r() * 14, drift = 36 + r() * 40;
      if (startX + drift > room) { var s = room / (startX + drift); startX *= s; drift *= s; }
      list.push({ t0: t0, dv: dv, lg: lg, x: side * Math.round(startX), drift: side * Math.round(drift),
        tilt: Math.round((r() * 2 - 1) * 6), cut: 0 });
    }
    this.bubbles = list;
  };

  /* ---------- the still layers, drawn once ---------- */
  Reel.prototype.build = function () {
    K = this.K;
    if (this.ring) { this.buildRingReel(); return; }
    if (this.follow) {
      var fstyle = (this.cfg.follow || {}).style;
      /* "Website counter" (user, 2026-10-14): the Onyx reel's DAY, invitation
         and bottom lines, with the website's own counter between them — from
         the name/rank row under the name bar down to the Today line. That
         counter is the Full screen card layout itself, drawn off screen and
         cropped, so it is the website's pixel for pixel. */
      this.siteStyle = fstyle === "site";
      this.onyx = fstyle === "onyx" || this.siteStyle;
      if (this.siteStyle) {
        var subCv = document.createElement("canvas");
        subCv.width = W; subCv.height = H;
        this.sub = new Reel(subCv, Object.assign({}, this.cfg, { layout: "card", cta: false, follow: null }), this.assets);
        K = this.K;   /* the sub-reel set the shared palette to its own */
      }
      if (this.onyx) {
        this.oneSprite = beadSprite("ivory", OB_D);
        this.onSprite = beadSprite("black", OB_D);
        this.spacerSprite = beadSprite("gold", OB_SPACER);
      }
      this.fsprites = { off: this.spriteAt(this.assets.wood, FB_D), on: this.spriteAt(this.assets.jade, FB_D) };
      this.LA = this.layer(); this.buildFollow(this.LA.getContext("2d"));
      if (this.cta) { this.LD = this.layer(); this.buildFollowEnd(this.LD.getContext("2d")); }
      return;
    }
    this.beadR = Math.min((Math.PI * 45 / 33) * 1.0687, (Math.PI * 45 / this.n) * 1.045);
    this.sprites = { off: this.sprite(this.assets[K.bead]), on: this.sprite(this.assets[K.beadOn]) };
    this.LA = this.layer(); this.buildBase(this.LA.getContext("2d"));
    this.LB = this.layer(); this.buildRing(this.LB.getContext("2d"));
    this.LC = this.layer(); this.buildCenter(this.LC.getContext("2d"));
    if (this.cta) { this.LD = this.layer(); this.buildCta(this.LD.getContext("2d")); }
  };

  Reel.prototype.sprite = function (img) {
    return this.spriteAt(img, this.beadR * 2 * 3.34 * this.sc);
  };
  Reel.prototype.spriteAt = function (img, d) {
    var px = Math.ceil(d * 1.5);
    var c = document.createElement("canvas");
    c.width = c.height = px;
    var g = c.getContext("2d");
    g.beginPath(); g.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2); g.clip();
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, px, px);
    return c;
  };

  /* ---------- the header and the foot ---------- */
  Reel.prototype.paintTop = function (ctx, full) {
    var end = full ? H : H * HEAD_END, emerald = this.cfg.header.style !== "black";
    if (emerald) {
      var g = ctx.createLinearGradient(0, 0, 0, end);
      g.addColorStop(0, "#010705"); g.addColorStop(0.45, "#03120d"); g.addColorStop(1, "#0a2a21");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, end);
      /* Full screen (the call to action) the glow sits behind the centred type. */
      var gy = full ? H * 0.5 : end * 0.78, gr = full ? 900 : 620;
      var r = ctx.createRadialGradient(W / 2, gy, 0, W / 2, gy, gr);
      r.addColorStop(0, "rgba(23,112,94,.42)"); r.addColorStop(1, "rgba(23,112,94,0)");
      ctx.fillStyle = r; ctx.fillRect(0, 0, W, end);
      var g2 = full ? H * 0.62 : end;
      var r2 = ctx.createRadialGradient(W / 2, g2, 0, W / 2, g2, full ? 520 : 360);
      r2.addColorStop(0, "rgba(199,154,91,.16)"); r2.addColorStop(1, "rgba(199,154,91,0)");
      ctx.fillStyle = r2; ctx.fillRect(0, 0, W, end);
      /* A strung-bead ornament, faint, behind the type. */
      ctx.save();
      ctx.beginPath(); ctx.rect(0, H * TOP_CLEAR, W, end - H * TOP_CLEAR); ctx.clip();
      ctx.fillStyle = "rgba(216,201,168,.07)";
      for (var i = 0; i < 26; i++) {
        var a = Math.PI * (0.06 + 0.88 * i / 25);
        ctx.beginPath(); ctx.arc(W / 2 - Math.cos(a) * 610, end * 1.55 - Math.sin(a) * 560, 9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, end);
    }
    var line = ctx.createLinearGradient(0, 0, W, 0);
    var tone = emerald ? "216,190,140" : "255,255,255";
    line.addColorStop(0, "rgba(" + tone + ",0)"); line.addColorStop(0.5, "rgba(" + tone + "," + (emerald ? 0.7 : 0.22) + ")"); line.addColorStop(1, "rgba(" + tone + ",0)");
    ctx.fillStyle = line; ctx.fillRect(0, end - 2, W, 2);
  };

  Reel.prototype.paintFoot = function (ctx) {
    var y = H * FOOT_START, emerald = this.cfg.header.style !== "black";
    if (emerald) {
      var g = ctx.createLinearGradient(0, y, 0, H);
      g.addColorStop(0, "#0a2a21"); g.addColorStop(1, "#010705");
      ctx.fillStyle = g;
    } else ctx.fillStyle = "#000";
    ctx.fillRect(0, y, W, H - y);
    var line = ctx.createLinearGradient(0, 0, W, 0);
    var tone = emerald ? "216,190,140" : "255,255,255";
    line.addColorStop(0, "rgba(" + tone + ",0)"); line.addColorStop(0.5, "rgba(" + tone + "," + (emerald ? 0.7 : 0.22) + ")"); line.addColorStop(1, "rgba(" + tone + ",0)");
    ctx.fillStyle = line; ctx.fillRect(0, y, W, 2);
  };

  /* Splits a headline into the fewest balanced lines that fit. */
  function wrapLines(ctx, str, font, maxW) {
    if (measure(ctx, str, font, 0) <= maxW) return [str];
    var words = str.split(/\s+/);
    if (words.length < 2) return [str];
    var best = null;
    for (var i = 1; i < words.length; i++) {
      var a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      var wa = measure(ctx, a, font, 0), wb = measure(ctx, b, font, 0);
      var worst = Math.max(wa, wb);
      if (!best || worst < best.worst) best = { lines: [a, b], worst: worst };
    }
    return best.lines;
  }

  /*
   * The header: the wordmark, the headline, and a row of two pills (the
   * domain, and the call to action). Everything is laid out at a scale k and
   * k comes down until the block fits the 15% band.
   */
  Reel.prototype.drawHeader = function (ctx, region) {
    var h = this.cfg.header, rtl = this.rtl;
    region = region || { top: H * TOP_CLEAR, bottom: H * HEAD_END - 22, k: 1 };
    var y0 = region.top, y1 = region.bottom, avail = y1 - y0 - 8, maxW = W - 100;
    var logo = h.logo && this.assets.logo ? this.assets.logo : null;
    var headline = (h.headline || "").trim(), domain = (h.domain || "").trim(), cta = (h.cta || "").trim();
    var arabicHead = RTL_RE.test(headline);
    var self = this;

    function plan(k) {
      var p = { k: k, items: [], total: 0 };
      if (logo) p.items.push({ kind: "logo", h: 58 * k, gap: 16 * k });
      if (headline) {
        var size = 66 * k, font = fontStr(arabicHead ? 700 : 800, size, arabicHead ? F_DEV : F_UI);
        var lines = wrapLines(ctx, headline, font, maxW);
        var wide = lines.some(function (l) { return measure(ctx, l, font, 0) > maxW; });
        p.items.push({ kind: "head", lines: lines, size: size, font: font, lh: size * (arabicHead ? 1.35 : 1.12), gap: 22 * k, wide: wide });
      }
      if (domain || cta) {
        var ps = 31 * k, ph = 66 * k, pad = 28 * k, ic = 30 * k, gap = 14 * k;
        var dw = domain ? measure(ctx, domain, fontStr(600, ps, F_UI), 0) + pad * 2 + ic + 12 * k : 0;
        var cw = cta ? measure(ctx, cta, fontStr(800, ps, F_UI), 0) + pad * 2 + ic + 12 * k : 0;
        var rowW = dw + cw + (dw && cw ? gap : 0);
        p.items.push({ kind: "row", ps: ps, ph: ph, pad: pad, ic: ic, gap: gap, dw: dw, cw: cw, w: rowW, wide: rowW > maxW });
      }
      p.items.forEach(function (it, i) {
        var ih = it.kind === "logo" ? it.h : it.kind === "head" ? it.lh * it.lines.length : it.ph;
        it.height = ih;
        p.total += ih + (i < p.items.length - 1 ? it.gap : 0);
      });
      p.fits = p.total <= avail && !p.items.some(function (it) { return it.wide; });
      return p;
    }

    var p = plan(region.k);
    for (var k = region.k - 0.03; !p.fits && k > 0.4; k -= 0.03) p = plan(k);
    var y = y0 + (avail - p.total) / 2 + 4;

    p.items.forEach(function (it) {
      if (it.kind === "logo") {
        var lw = logo.width * (it.h / logo.height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(logo, W / 2 - lw / 2, y, lw, it.h);
      } else if (it.kind === "head") {
        for (var i = 0; i < it.lines.length; i++) {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
          text(ctx, it.lines[i], { x: W / 2, top: y + i * it.lh, h: it.lh, size: it.size, weight: arabicHead ? 700 : 800,
            family: arabicHead ? F_DEV : F_UI, ls: arabicHead ? 0 : -it.size * 0.012, align: "center",
            color: function (x, ty, w, th) {
              var g = ctx.createLinearGradient(0, ty, 0, ty + th);
              g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#efe3c6");
              return g;
            }, maxW: maxW, minScale: 0.6 });
          ctx.restore();
        }
      } else {
        var x = W / 2 - it.w / 2;
        var order = [];
        if (it.dw) order.push("domain");
        if (it.cw) order.push("cta");
        if (rtl) order.reverse();
        order.forEach(function (kind) {
          var w = kind === "domain" ? it.dw : it.cw, label = kind === "domain" ? domain : cta;
          var r = it.ph / 2;
          ctx.save();
          if (kind === "domain") {
            rr(ctx, x, y, w, it.ph, r); ctx.fillStyle = "rgba(255,255,255,.09)"; ctx.fill();
            rr(ctx, x + 0.75, y + 0.75, w - 1.5, it.ph - 1.5, r - 0.75); ctx.strokeStyle = "rgba(255,255,255,.26)"; ctx.lineWidth = 1.5; ctx.stroke();
          } else {
            ctx.shadowColor = "rgba(217,178,108,.45)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 6;
            rr(ctx, x, y, w, it.ph, r);
            ctx.fillStyle = cssGradient(ctx, x, y, w, it.ph, 135, [[0, "#f8e6b8"], [0.5, "#e0bb76"], [1, "#c48d47"]]);
            ctx.fill();
            ctx.shadowColor = "transparent";
            ctx.save(); rr(ctx, x, y, w, it.ph, r); ctx.clip();
            ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(x, y, w, 1.5);
            ctx.restore();
          }
          ctx.restore();
          var ink = kind === "domain" ? "#eaf4f0" : "#10231c";
          var iconFirst = !rtl;
          var ix = iconFirst ? x + it.pad : x + w - it.pad - it.ic;
          var tx = iconFirst ? ix + it.ic + 12 * p.k : x + it.pad;
          ctx.save();
          if (rtl && kind === "cta") { ctx.translate(ix * 2 + it.ic, 0); ctx.scale(-1, 1); }
          strokeIcon(ctx, kind === "domain" ? "link" : "arrow", ix, y + (it.ph - it.ic) / 2, it.ic, kind === "domain" ? "#9fd6c3" : "#10231c", 2.4);
          ctx.restore();
          text(ctx, label, { x: tx, top: y, h: it.ph, size: it.ps, weight: kind === "domain" ? 600 : 800, align: "left", color: ink });
          x += w + it.gap;
        });
      }
      y += it.height + it.gap;
    });
    void self;
  };

  Reel.prototype.buildBase = function (ctx) {
    var S = this.S, sc = this.sc;

    ctx.fillStyle = K.bg;
    ctx.fillRect(0, 0, W, H);
    if (this.full) {
      ctx.fillStyle = K.surface; ctx.fillRect(0, 0, W, H);
    } else {
      this.paintTop(ctx);
      this.drawHeader(ctx);
      this.paintFoot(ctx);
      this.drawLines(ctx, this.cfg.bottomLines, H * FOOT_START, H * (1 - FOOT_START), 0.62);
    }

    this.toCard(ctx);

    /* The card. */
    /* Full screen the card is the frame: no edge, no shadow. */
    if (!this.full) {
      boxShadow(ctx, sc, function (sp) { rr(ctx, sp, sp, CARD_W - sp * 2, CARD_H - sp * 2, 18); }, 0, 10, 30, 0, K.shadowCard);
      rr(ctx, -1, -1, CARD_W + 2, CARD_H + 2, 19);
      ctx.fillStyle = K.border; ctx.fill();
    }
    rr(ctx, 0, 0, CARD_W, CARD_H, 18);
    ctx.fillStyle = K.surface; ctx.fill();

    /* Heading and the pill under it. */
    var hero = this.hero;
    var h1grad = function (x, y, w, h) {
      return cssGradient(ctx, x, y, w, h, 100, [[0, K.accentHover], [0.45, K.accent], [1, K.warm]]);
    };
    if (hero.arabic) {
      text(ctx, hero.h1, { x: 198, top: 4, h: 35, size: 28, weight: 400, family: F_DEV, align: "center", color: h1grad, maxW: 364, minScale: 0.6 });
    } else {
      text(ctx, hero.h1, { x: 198, top: 9, h: 25, size: 20, weight: 700, ls: -0.2, align: "center", color: h1grad, maxW: 364, minScale: 0.6 });
    }
    var sub = hero.arabic ? hero.sub : hero.sub.toUpperCase();
    var subLs = RTL_RE.test(sub) ? 0 : 1.61;
    var subFont = fontStr(700, 11.5, F_UI);
    var sw = Math.min(measure(ctx, sub, subFont, subLs), 352);
    var pw = sw + 26;
    rr(ctx, 198 - pw / 2, 41.4, pw, 27, 13.5);
    ctx.fillStyle = K.accentSoft; ctx.fill();
    ctx.strokeStyle = K.accentLine; ctx.lineWidth = 1;
    rr(ctx, 198 - pw / 2 + 0.5, 41.9, pw - 1, 26, 13); ctx.stroke();
    text(ctx, sub, { x: 198, top: 45.4, h: 18.98, size: 11.5, weight: 700, ls: subLs, align: "center", color: K.accentInk, maxW: 352, minScale: 0.6 });

    /* The name bar. */
    boxShadow(ctx, sc, function (sp) { rr(ctx, 8 + sp, 92.4 + sp, 380 - sp * 2, 56 - sp * 2, 24); }, 0, 1, 2, 0, "rgba(0,0,0,.04)");
    boxShadow(ctx, sc, function (sp) { rr(ctx, 8 - sp, 92.4 - sp, 380 + sp * 2, 56 + sp * 2, 24); }, 0, 6, 18, -10, "rgba(" + K.glow + ",.45)");
    rr(ctx, 8, 92.4, 380, 56, 24);
    ctx.fillStyle = cssGradient(ctx, 8, 92.4, 380, 56, this.rtl ? 225 : 135, [[0, K.surface], [0.55, K.surface], [1, K.accentSoft]]);
    ctx.fill();
    rr(ctx, 8.5, 92.9, 379, 55, 23.5);
    ctx.strokeStyle = K.accentLine; ctx.lineWidth = 1; ctx.stroke();

    var dotX = this.mx(23, 34);
    ctx.beginPath(); ctx.arc(dotX + 17, 120.4, 17, 0, Math.PI * 2);
    ctx.fillStyle = K.accent; ctx.fill();
    ctx.save();
    ctx.translate(dotX + 17 - 8.5, 120.4 - 8.5); ctx.scale(17 / 24, 17 / 24);
    ctx.beginPath(); ctx.arc(12, 12, 8, 0, Math.PI * 2);
    ctx.strokeStyle = K.onAccent; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(12, 4, 1.9, 0, Math.PI * 2); ctx.fillStyle = K.onAccent; ctx.fill();
    ctx.restore();

    var chevX = this.mx(355, 18);
    strokeIcon(ctx, "chevron", chevX, 111.4, 18, K.subtle, 1.8);

    var d = this.cfg.dhikr;
    var dvFont = fontStr(400, 18, F_DEV);
    var dvText = this.same ? "" : ellipsize(ctx, d.n, dvFont, 0, 119);
    var dvW = dvText ? measure(ctx, dvText, dvFont, 0) : -12;
    var dvRight = 343;
    text(ctx, dvText, { x: this.rtl ? CARD_W - dvRight : dvRight, top: 106.9, h: 27, size: 18, family: F_DEV, align: this.rtl ? "left" : "right", color: K.accentInk });
    var titleMax = (dvRight - dvW - 12) - 69;
    /* With the English name under it the title moves up to make room, the two
       lines centred in the bar together (measured on /hi/, 2026-10-12). */
    var tx = this.rtl ? CARD_W - 69 : 69, talign = this.rtl ? "right" : "left";
    text(ctx, this.same ? d.n : this.lt, { x: tx, top: this.en ? 103.25 : 110.7, h: 19.4, size: 15.5, weight: 600, align: talign, color: K.fg, maxW: titleMax, minScale: 0.8 });
    if (this.en) text(ctx, this.en, { x: tx, top: 122.65, h: 14.95, size: 11.5, align: talign, color: K.muted, maxW: titleMax, minScale: 0.8 });

    /* The rank pill is drawn per frame (it moves when the mala is banked); its
       width is fixed here from the wider of its two values. */
    var smallFont = fontStr(400, 9, F_UI), valFont = fontStr(700, 14, F_UI);
    var r0 = rankText(this.rank0, this.digits.bind(this), this.cfg.lang), r1 = rankText(this.rank1, this.digits.bind(this), this.cfg.lang);
    var rkW = Math.max(measure(ctx, S.rank, smallFont, 0.36), measure(ctx, r0, valFont, 0), measure(ctx, r1, valFont, 0));
    this.rkW = Math.min(rkW, 70);
    this.rankW = 10 + 18 + 6 + 1 + 6 + this.rkW + 10 + 2;

    var fsMax = 380 - 2 * (this.rankW + 8);
    var fsFont = fontStr(600, 17, F_DEV);
    var fsText = ellipsize(ctx, d.n, fsFont, 0, fsMax - 34);
    var fsW = measure(ctx, fsText, fsFont, 0) + 34;
    rr(ctx, 198 - fsW / 2, 166.4, fsW, 36, 18);
    ctx.fillStyle = K.accentSoft; ctx.fill();
    rr(ctx, 198 - fsW / 2 + 0.5, 166.9, fsW - 1, 35, 17.5);
    ctx.strokeStyle = K.accentLine; ctx.stroke();
    text(ctx, fsText, { x: 198, top: 166.4, h: 36, size: 17, weight: 600, family: F_DEV, align: "center", color: K.accentInk });

    /* Stat labels and the rule under them. */
    var labels = [S.today, S.mala, S.total, S.sTime];
    for (var i = 0; i < 4; i++) {
      var cx = this.mx(8 + i * 97, 89) + 44.5;
      var lab = RTL_RE.test(labels[i]) ? labels[i] : labels[i].toUpperCase();
      text(ctx, lab, { x: cx, top: 608.4 + DY, h: 15.2, size: 9.5, weight: 600, ls: RTL_RE.test(lab) ? 0 : 1.52, align: "center", color: K.subtle, maxW: 88, minScale: 0.6 });
    }
    ctx.fillStyle = K.border; ctx.fillRect(8, 660.6 + DY, 380, 1);

    /* The control rail, all but Undo, which lights up on the first count. */
    this.ctl(ctx, 0, "full", S.fullS, "plain");
    this.ctl(ctx, 2, "target", this.fmt(this.cfg.count), "primary");
    this.ctl(ctx, 3, "reset", S.reset, "quiet");
    this.ctl(ctx, 4, "more", S.more, "plain");

    /* The mode box. */
    rr(ctx, 8, 727.6 + DY, 380, 46, 23);
    ctx.fillStyle = K.sunken; ctx.fill();
    rr(ctx, 8.5, 728.1 + DY, 379, 45, 22.5);
    ctx.strokeStyle = K.border; ctx.lineWidth = 1; ctx.stroke();
    var modes = [S.mUp, S.mDown, S.mTimer, S.mAuto, S.mHaptic];
    var size = 12.5, widths, sum, gap = 2, avail = 374 - gap * 4;
    for (;;) {
      widths = []; sum = 0;
      for (var j = 0; j < 5; j++) {
        var mw = measure(ctx, modes[j], fontStr(j === 0 ? 600 : 500, size, F_UI), 0) + 13.2 + 2;
        widths.push(mw); sum += mw;
      }
      if (sum <= avail || size <= 7.5) break;
      size -= 0.25;
    }
    var extra = Math.max(0, (avail - sum) / 5);
    var x = 11;
    for (var m = 0; m < 5; m++) {
      var cw = widths[m] + extra;
      var bx = this.mx(x, cw);
      if (m === 0) {
        boxShadow(ctx, sc, function (sp) { rr(ctx, bx + sp, 730.6 + DY + sp, cw - sp * 2, 40 - sp * 2, 20); }, 0, 1, 3, 0, K.shadowSm);
        rr(ctx, bx, 730.6 + DY, cw, 40, 20); ctx.fillStyle = K.surface; ctx.fill();
        rr(ctx, bx + 0.5, 731.1 + DY, cw - 1, 39, 19.5); ctx.strokeStyle = K.accentLine; ctx.stroke();
      }
      text(ctx, modes[m], { x: bx + cw / 2, top: 730.6 + DY, h: 40, size: size, weight: m === 0 ? 600 : 500, align: "center",
        color: m === 0 ? K.accentInk : K.muted, maxW: cw - 6, minScale: 0.7 });
      x += cw + gap;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  Reel.prototype.drawRank = function (ctx, t) {
    var S = this.S, rankW = this.rankW, rkW = this.rkW;
    var moved = this.rank1 !== this.rank0 && t >= this.rankAt;
    var val = rankText(moved ? this.rank1 : this.rank0, this.digits.bind(this), this.cfg.lang);
    var since = t - this.rankAt;
    var pulse = moved && since < 0.7 ? Math.sin(Math.PI * easeOut(since / 0.7)) : 0;
    var rankX = this.mx(388 - rankW, rankW);
    ctx.save();
    if (pulse) {
      ctx.translate(rankX + rankW / 2, 184.4); ctx.scale(1 + 0.07 * pulse, 1 + 0.07 * pulse); ctx.translate(-(rankX + rankW / 2), -184.4);
      boxShadow(ctx, this.sc, function (sp) { rr(ctx, rankX - sp, 166.4 - sp, rankW + sp * 2, 36 + sp * 2, 12); }, 0, 0, 16, 2, "rgba(212,160,23," + (0.55 * pulse).toFixed(3) + ")");
    }
    rr(ctx, rankX, 166.4, rankW, 36, 12);
    ctx.fillStyle = K.accentSoft; ctx.fill();
    rr(ctx, rankX + 0.5, 166.9, rankW - 1, 35, 11.5);
    ctx.strokeStyle = pulse ? hexA("#d4a017", (0.4 + 0.6 * pulse).toFixed(3)) : K.accentLine; ctx.lineWidth = 1; ctx.stroke();
    var crownX = this.rtl ? rankX + rankW - 11 - 18 : rankX + 11;
    ctx.save(); ctx.translate(crownX, 175.4); ctx.scale(18 / 24, 18 / 24);
    ctx.fillStyle = K.gold; ctx.fill(path("crown")); ctx.restore();
    var divX = this.rtl ? crownX - 6 - 1 : crownX + 18 + 6;
    ctx.fillStyle = K.accentLine; ctx.fillRect(divX, 174.5, 1, 19.7);
    var rkX = this.rtl ? divX - 6 : divX + 1 + 6;
    var rkAlign = this.rtl ? "right" : "left";
    text(ctx, S.rank, { x: rkX, top: 171.1, h: 10.35, size: 9, ls: 0.36, align: rkAlign, color: K.subtle, maxW: rkW });
    text(ctx, val, { x: rkX, top: 181.5, h: 16.1, size: 14, weight: 700, align: rkAlign, color: K.accentInk, maxW: rkW });
    ctx.restore();
  };

  Reel.prototype.ctl = function (ctx, i, icon, label, kind, alpha) {
    var x = this.mx(8 + i * 77, 72), y = 667.6 + DY;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    var color = kind === "primary" ? K.onAccent : kind === "quiet" ? K.subtle : K.muted;
    if (kind === "primary") {
      boxShadow(ctx, this.sc, function (sp) { rr(ctx, x + sp, y + sp, 72 - sp * 2, 50 - sp * 2, 16); }, 0, 1, 3, 0, K.shadowSm);
      rr(ctx, x, y, 72, 50, 16); ctx.fillStyle = K.accent; ctx.fill();
    } else if (kind === "plain") {
      rr(ctx, x, y, 72, 50, 16); ctx.fillStyle = K.surface; ctx.fill();
      rr(ctx, x + 0.5, y + 0.5, 71, 49, 15.5); ctx.strokeStyle = K.border; ctx.lineWidth = 1; ctx.stroke();
    }
    strokeIcon(ctx, icon, x + 36 - 8.5, y + 9.7, 17, color, icon === "more" ? 2.4 : 1.7);
    text(ctx, label, { x: x + 36, top: y + 28.7, h: 11.5, size: 10, weight: 500, align: "center", color: color, maxW: 66, minScale: 0.7 });
    ctx.restore();
  };

  /* Free text in the foot band: the first line a size up, shrunk to fit. */
  Reel.prototype.drawLines = function (ctx, lines, top, height, scaleTo) {
    lines = (lines || []).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return;
    var maxW = W - 100, base = 92 * scaleTo, lead = 1.18;
    function sizes(b) { return lines.map(function (_, i) { return i === 0 ? b : b * 0.78; }); }
    var sz;
    for (;;) {
      sz = sizes(base);
      var total = 0, fits = true;
      for (var i = 0; i < lines.length; i++) {
        total += sz[i] * lead;
        if (measure(ctx, lines[i], fontStr(800, sz[i], F_UI), 0) > maxW) fits = false;
      }
      if ((fits && total <= height * 0.8) || base < 16) break;
      base -= 1;
    }
    var block = 0;
    for (var k = 0; k < lines.length; k++) block += sz[k] * lead;
    var y = top + (height - block) / 2;
    for (var j = 0; j < lines.length; j++) {
      text(ctx, lines[j], { x: W / 2, top: y, h: sz[j] * lead, size: sz[j], weight: j === 0 ? 800 : 600, align: "center",
        color: j === 0 ? "#ffffff" : "#d9e6e1", maxW: maxW, minScale: 0.5 });
      y += sz[j] * lead;
    }
  };

  /* Stage coordinates: the ring's SVG is a 100-unit box on a 334px stage. */
  var SX = 31, SY = 210.4, U = 3.34, SCX = 198, SCY = 377.4;
  function sx(v) { return SX + v * U; }
  function sy(v) { return SY + v * U; }

  Reel.prototype.beadAt = function (i) {
    var SUMERU = -Math.PI / 2 + (21.5 * Math.PI * 2) / 33;
    var a = SUMERU + ((i + 0.5) * Math.PI * 2) / this.n;
    return [50 + 45 * Math.cos(a), 50 + 45 * Math.sin(a)];
  };

  Reel.prototype.buildRing = function (ctx) {
    this.toCard(ctx);
    /* The disc and the track. */
    var g = ctx.createRadialGradient(SCX, SCY, 0, SCX, SCY, 39.4 * U);
    g.addColorStop(0, hexA(K.surface, 0));
    g.addColorStop(0.6, hexA(K.surface, 0));
    g.addColorStop(1, hexA(K.accent, 0.07));
    ctx.beginPath(); ctx.arc(SCX, SCY, 39.4 * U, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); ctx.arc(SCX, SCY, 39.4 * U, 0, Math.PI * 2);
    ctx.strokeStyle = K.border; ctx.lineWidth = 1.7 * U; ctx.stroke();
    ctx.beginPath(); ctx.arc(SCX, SCY, 37.9 * U, 0, Math.PI * 2);
    ctx.globalAlpha = 0.6; ctx.strokeStyle = K.accentLine; ctx.lineWidth = 0.35 * U; ctx.stroke();
    ctx.globalAlpha = 1;

    /* The imam bead and its tassel, hung off the lower left. */
    ctx.save();
    ctx.translate(SCX, SCY); ctx.rotate(-11 * Math.PI / 180); ctx.translate(-SCX, -SCY);
    ctx.save();
    ctx.translate(sx(-5.19), sy(94.79)); ctx.rotate(-13 * Math.PI / 180); ctx.scale(11.31 * U, 15.99 * U);
    var ts = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    ts.addColorStop(0, "rgba(" + K.beadShade + ",.17)");
    ts.addColorStop(0.55, "rgba(" + K.beadShade + ",.11)");
    ts.addColorStop(1, "rgba(" + K.beadShade + ",0)");
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fillStyle = ts; ctx.fill();
    ctx.restore();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.assets[K.tail], sx(-18.01), sy(61.94), 28.54 * U, 48.70 * U);
    ctx.restore();

    /* The shadow the beads drop on the paper. */
    var r = this.beadR;
    for (var i = 0; i < this.n; i++) {
      var p = this.beadAt(i);
      var cx = sx(p[0] + r * 0.12), cy = sy(p[1] + r * 0.26), rad = r * 1.34 * U;
      var bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      bg.addColorStop(0, "rgba(" + K.beadShade + ",.26)");
      bg.addColorStop(0.55, "rgba(" + K.beadShade + ",.17)");
      bg.addColorStop(1, "rgba(" + K.beadShade + ",0)");
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  Reel.prototype.buildCenter = function (ctx) {
    var S = this.S, d = this.cfg.dhikr;
    this.toCard(ctx);
    text(ctx, S.of + " " + this.fmt(this.cfg.count), { x: SCX, top: 384, h: 15.23, size: 12.69, weight: 500, align: "center", color: K.fg, maxW: 200 });
    text(ctx, S.r + " " + this.fmt(1), { x: SCX, top: 400.6, h: 12.94, size: 10.35, align: "center", color: K.muted, maxW: 200 });

    /* The lotus divider. */
    var lg = ctx.createLinearGradient(110.2, 0, 183.7, 0);
    lg.addColorStop(0, hexA(K.accentLine, 0)); lg.addColorStop(1, K.accentLine);
    ctx.fillStyle = lg; ctx.fillRect(110.2, 425.4, 73.5, 1);
    var rg = ctx.createLinearGradient(212.3, 0, 285.8, 0);
    rg.addColorStop(0, K.accentLine); rg.addColorStop(1, hexA(K.accentLine, 0));
    ctx.fillStyle = rg; ctx.fillRect(212.3, 425.4, 73.5, 1);
    ctx.save();
    ctx.translate(189, 420.9); ctx.scale(18 / 64, 18 / 64);
    ctx.globalAlpha = 0.55; ctx.strokeStyle = K.accent; ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke(path("crescent")); ctx.stroke(path("star"));
    ctx.restore();

    text(ctx, d.n, { x: SCX, top: 435.7, h: 21.71, size: 17.37, weight: 600, family: F_DEV, align: "center", color: K.digit, maxW: 220, minScale: 0.6 });
    if (!this.same) text(ctx, this.lt, { x: SCX, top: 458.1, h: 13.46, size: 10.35, align: "center", color: K.fg, maxW: 202, minScale: 0.75 });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  /* ---------- one frame ---------- */
  Reel.prototype.countAt = function (t) {
    var c = 0;
    while (c < this.taps.length && this.taps[c] <= t + 1e-9) c++;
    return c;
  };

  Reel.prototype.draw = function (t, ctx) {
    ctx = ctx || this.ctx;
    K = this.K;
    if (this.follow) { this.drawFollow(t, ctx); return; }
    if (this.ring) { this.drawRingReel(t, ctx); return; }
    var cfg = this.cfg, S = this.S;
    var c = this.countAt(t);
    var tapT = c > 0 ? this.taps[c - 1] : -10;
    var since = t - tapT;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.LA, 0, 0);
    this.toCard(ctx);
    this.drawRank(ctx, t);

    /* The halo breathes behind the ring. */
    var ph = (t % 5.5) / 5.5;
    var hs = track([[0, 1], [0.5, 1.045], [1, 1]], ph, easeInOut);
    var ho = track([[0, 0.5], [0.5, 0.78], [1, 0.5]], ph, easeInOut);
    var hr = 213.8;
    var hg = ctx.createRadialGradient(SCX, SCY, 0, SCX, SCY, hr * Math.SQRT2 * hs);
    hg.addColorStop(0, "rgba(" + K.glow + ",.16)");
    hg.addColorStop(0.52, "rgba(" + K.glow + ",.05)");
    hg.addColorStop(0.72, "rgba(" + K.glow + ",0)");
    ctx.globalAlpha = ho;
    ctx.beginPath(); ctx.arc(SCX, SCY, hr * hs, 0, Math.PI * 2); ctx.fillStyle = hg; ctx.fill();
    ctx.globalAlpha = 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.LB, 0, 0);
    this.toCard(ctx);

    /* The beads: a counted bead is jade, the rest bare wood (onyx in Heritage). */
    var on = Math.min(this.n, Math.ceil((c / cfg.count) * this.n - 1e-6));
    var r = this.beadR * U;
    for (var i = 0; i < this.n; i++) {
      var p = this.beadAt(i);
      ctx.drawImage(i < on ? this.sprites.on : this.sprites.off, sx(p[0]) - r, sy(p[1]) - r, r * 2, r * 2);
    }

    /* The ripple of the last count: off (Rajan, 2026-10-12) — the reel reads
       cleaner without a flash on every tap. TAP_EFFECT turns it back on. */
    if (TAP_EFFECT && since >= 0 && since < 0.62) {
      var rp = easeOut(since / 0.62);
      var rs = 0.4 + 0.6 * rp, ro = 0.9 * (1 - rp);
      var rr0 = 110 * rs;
      var rg = ctx.createRadialGradient(SCX, SCY, 0, SCX, SCY, rr0 * Math.SQRT2);
      rg.addColorStop(0, "rgba(" + K.glow + ",.4)");
      rg.addColorStop(0.45, "rgba(" + K.glow + ",.12)");
      rg.addColorStop(0.7, "rgba(" + K.glow + ",0)");
      ctx.globalAlpha = ro;
      ctx.beginPath(); ctx.arc(SCX, SCY, rr0, 0, Math.PI * 2); ctx.fillStyle = rg; ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (cfg.bubbles !== false) this.drawBubbles(ctx, t);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.LC, 0, 0);
    this.toCard(ctx);

    /* The number rolls up on every count. */
    var dstr = this.fmt(c);
    var dsize = Math.min(96.86, 92 * U / Math.max(1, dstr.length));
    var roll = c > 0 && since < 0.22 ? easeOut(since / 0.22) : 1;
    ctx.globalAlpha = roll;
    text(ctx, dstr, { x: SCX, top: 283.2 + dsize * 0.42 * (1 - roll) + (96.86 - dsize) / 2, h: dsize, size: dsize, weight: 700,
      ls: -dsize * 0.03, family: F_DISPLAY, align: "center", color: K.digit });
    ctx.globalAlpha = 1;

    /* The tap button, pressed on each count. */
    var press = 1;
    if (TAP_EFFECT && c > 0 && since < 0.24) press = since < 0.08 ? 1 - 0.04 * easeOut(since / 0.08) : 0.96 + 0.04 * easeOut((since - 0.08) / 0.16);
    if (!cfg.noTap) this.drawTap(ctx, press);

    /* The numbers under the ring. */
    var st = cfg.start || {};
    var rounds = Math.floor(c / cfg.count);
    var elapsed = c > 0 ? Math.max(0, Math.floor(t - this.taps[0])) : 0;
    var mm = this.digits(String(Math.floor(elapsed / 60)).padStart(2, "0") + ":" + String(elapsed % 60).padStart(2, "0"));
    var vals = [this.fmt((st.today || 0) + c), this.fmt((st.mala || 0) + rounds), this.fmt((st.total || 0) + c), mm];
    for (var k = 0; k < 4; k++) {
      var cx = this.mx(8 + k * 97, 89) + 44.5;
      var v = vals[k];
      var em = k === 0;
      var vs = em ? 21 : 18;
      if (v.length > 8) vs = em ? 13.5 : 12.5; else if (v.length > 6) vs = em ? 15 : 15;
      text(ctx, v, { x: cx, top: 626.5 + DY, h: em ? 22 : 18.9, size: vs, weight: 500, family: F_DISPLAY, align: "center", color: em ? K.accent : K.fg, maxW: 88 });
    }
    this.ctl(ctx, 1, "undo", S.undo, "plain", c > 0 ? 1 : 0.38);

    /* A finished tasbih: the ring bursts and the congratulations pill pops. */
    var sinceDone = t - this.lastTap;
    if (c >= cfg.count && sinceDone >= 0 && sinceDone < 0.78) {
      var bp = easeOut(sinceDone / 0.78);
      ctx.globalAlpha = 0.7 * (1 - bp);
      ctx.beginPath(); ctx.arc(SCX, SCY, (167 - 1) * (0.86 + 0.64 * bp), 0, Math.PI * 2);
      ctx.strokeStyle = K.warm; ctx.lineWidth = 2; ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (cfg.congrats && c >= cfg.count && sinceDone >= 0) this.drawPill(ctx, sinceDone);

    /* The closing call to action fades in over the last frame. */
    if (this.cta && t >= this.ctaAt) {
      ctx.globalAlpha = easeOut(Math.min(1, (t - this.ctaAt) / 0.35));
      ctx.drawImage(this.LD, 0, 0);
      ctx.globalAlpha = 1;
    }
  };

  Reel.prototype.drawTap = function (ctx, press) {
    var label = this.S.tapC;
    var font = fontStr(600, 14, F_UI);
    var tw = Math.min(measure(ctx, label, font, 0.28), 300);
    var w = 6 + 30 + 10 + tw + 18, h = 42, x = 198 - w / 2, y = 554.4;
    ctx.save();
    ctx.translate(198, y + h / 2); ctx.scale(press, press); ctx.translate(-198, -(y + h / 2));
    boxShadow(ctx, this.sc, function (sp) { rr(ctx, x - sp, y - sp, w + sp * 2, h + sp * 2, 21); }, 0, 6, 18, -6, "rgba(" + K.glow + ",.55)");
    rr(ctx, x, y, w, h, 21);
    ctx.fillStyle = cssGradient(ctx, x, y, w, h, this.rtl ? 225 : 135, [[0, K.accentHover], [0.55, K.accent], [1, K.warm]]);
    ctx.fill();
    ctx.save(); rr(ctx, x, y, w, h, 21); ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(x, y, w, 1);
    ctx.restore();
    var ix = this.rtl ? x + w - 6 - 15 : x + 6 + 15, iy = y + 21;
    ctx.beginPath(); ctx.arc(ix, iy, 15, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fill();
    ctx.beginPath(); ctx.arc(ix, iy, 8, 0, Math.PI * 2); ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(ix, iy, 3.2, 0, Math.PI * 2); ctx.fillStyle = K.onAccent; ctx.fill();
    var tx = this.rtl ? x + 18 : x + 46;
    text(ctx, label, { x: tx, top: y + 9.8, h: 22.4, size: 14, weight: 600, ls: 0.28, align: "left", color: K.onAccent, maxW: 300 });
    ctx.restore();
  };

  Reel.prototype.drawBubbles = function (ctx, t) {
    var d = this.cfg.dhikr;
    for (var i = 0; i < this.bubbles.length; i++) {
      var b = this.bubbles[i];
      var age = t - b.t0;
      if (age < 0 || age >= 2.4 || (b.cut && t >= b.cut)) continue;
      var p = age / 2.4;
      var op = track([[0, 0], [0.12, 1], [0.6, 0.95], [1, 0]], p, easeBubble);
      var ty = track([[0, 10], [0.12, -8], [0.24, -26], [0.6, -130], [1, -235]], p, easeBubble);
      var scl = track([[0, 0.55], [0.12, 1.08], [0.24, 1], [0.6, 1], [1, 0.9]], p, easeBubble);
      var dx = track([[0, 0], [0.24, 0], [0.6, b.drift * 0.55], [1, b.drift]], p, easeBubble);
      var rot = track([[0, 0], [0.24, 0], [0.6, b.tilt], [1, -b.tilt]], p, easeBubble);

      var label = b.dv ? d.n : this.lt;
      var size = b.dv ? (b.lg ? 17 : 15) : (b.lg ? 15 : 13);
      var lh = b.dv ? 1.5 : 1.4;
      var padL = b.lg ? 13 : 11, padR = b.lg ? 16 : 14, padY = b.lg ? 6 : 5;
      var font = fontStr(600, size, b.dv ? F_DEV : F_UI);
      var maxText = 280 - padL - padR - 13 - 2;
      label = ellipsize(ctx, label, font, b.dv ? 0 : 0.13, maxText);
      var tw = measure(ctx, label, font, b.dv ? 0 : 0.13);
      var w = padL + 13 + tw + padR + 2, h = size * lh + padY * 2 + 2;
      var cx = SCX + b.x + dx, cy = (SY + 334 - 3.34) - h / 2 + ty;

      ctx.save();
      ctx.globalAlpha = op;
      ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.scale(scl, scl);
      var x = -w / 2, y = -h / 2;
      boxShadow(ctx, this.sc * scl, function (sp) { rr(ctx, x - sp, y - sp, w + sp * 2, h + sp * 2, h / 2); }, 0, 10, 24, -12, "rgba(" + K.glow + ",.7)");
      rr(ctx, x - 3, y - 3, w + 6, h + 6, h / 2 + 3); ctx.fillStyle = "rgba(" + K.glow + ",.07)"; ctx.fill();
      rr(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = cssGradient(ctx, x, y, w, h, 135, [[0, K.surface], [1, K.accentSoft]]);
      ctx.fill();
      rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, h / 2 - 0.5);
      ctx.strokeStyle = hexA(K.accent, 0.38); ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255," + (this.cfg.theme === "heritage" ? 0.08 : 0.55) + ")"; ctx.fillRect(x + h / 2, y + 1, w - h, 1);
      var dotX = x + 1 + padL + 3, dotY = 0;
      ctx.save();
      ctx.shadowColor = "rgba(" + K.glow + ",.55)"; ctx.shadowBlur = 10 * this.sc * scl;
      ctx.beginPath(); ctx.arc(dotX, dotY, 3, 0, Math.PI * 2); ctx.fillStyle = K.warm; ctx.fill();
      ctx.restore();
      text(ctx, label, { x: x + 1 + padL + 13, top: -size * lh / 2, h: size * lh, size: size, weight: 600, ls: b.dv ? 0 : 0.13,
        family: b.dv ? F_DEV : F_UI, align: "left", color: K.accentInk });
      ctx.restore();
    }
  };

  /* The site shows it pinned to the bottom of the screen; here it takes the
     foot band, over any foot text. */
  Reel.prototype.drawPill = function (ctx, since) {
    var p = since < 0.24 ? easeOut(since / 0.24) : 1;
    if (!this.full && this.cfg.bottomLines.some(function (l) { return l.trim(); })) {
      ctx.save(); ctx.globalAlpha = p; this.paintFoot(ctx); ctx.restore();
    }
    var label = this.S.mileDone.replace("{n}", this.fmt(1)) + " ✓";
    var k = 2.4;
    var font = fontStr(600, 13 * k, F_UI);
    var tw = Math.min(measure(ctx, label, font, 0), W - 160);
    var w = tw + 36 * k, h = (13 * 1.6 + 18) * k;
    /* Full screen it sits at the bottom of the screen, as the site's does. */
    var cy = this.full ? H - 64 - h / 2 : H * (FOOT_START + (1 - FOOT_START) / 2);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(W / 2, cy); ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8;
    rr(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.fillStyle = K.surface; ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2.5; ctx.strokeStyle = K.warm;
    rr(ctx, -w / 2 + 1.25, -h / 2 + 1.25, w - 2.5, h - 2.5, h / 2 - 1.25); ctx.stroke();
    text(ctx, label, { x: 0, top: -h / 2, h: h, size: 13 * k, weight: 600, align: "center", color: K.warm, maxW: W - 160 });
    ctx.restore();
  };

  /* The call to action: the header's logo, headline, domain and button, large
     and centred on the header's own background, inside a faint ring of beads. */
  Reel.prototype.buildCta = function (ctx) {
    this.paintTop(ctx, true);
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,.06)";
    for (var i = 0; i < 33; i++) {
      var a = -Math.PI / 2 + (i * Math.PI * 2) / 33;
      ctx.beginPath(); ctx.arc(W / 2 + Math.cos(a) * 455, H / 2 + Math.sin(a) * 455, 15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    this.drawHeader(ctx, { top: H / 2 - 340, bottom: H / 2 + 340, k: 1.7 });
  };

  /* ---------- follow-along ----------
     Everything that matters sits inside Instagram's safe area (clear of the
     top bar, the right-hand buttons and the caption at the bottom): roughly
     y 200–1560, x 60–960. */
  var FL = { day: 214, hookTop: 290, hookH: 200, cardTop: 520, cardH: 300, countTop: 860, countH: 290,
    beadY: 1290, siteTop: 1440, siteH: 70, pill: 1548 };
  var GOLD = "#e0bb76";

  /* The way to the website as a button: the domain with a link glyph, or,
     with no domain, the "Link in bio" text alone. Gold; in Onyx, cream like
     the name card, with a drawn link icon in place of the emoji. */
  Reel.prototype.drawSitePill = function (ctx, cy, size) {
    var f = this.cfg.follow || {}, domain = (f.domain || "").trim();
    var label = domain || this.followText(f.bio);
    if (this.onyx) label = noHandEmoji(label);
    if (!label) return;
    if (this.onyx) { this.drawCreamPill(ctx, cy, size, label); return; }
    var green = false, fam = familyFor(label);
    var font = fontStr(800, size, fam), ic = domain ? size * 0.9 : 0, pad = size * 0.8, gap = domain ? size * 0.3 : 0;
    var w = Math.min(W - 120, Math.ceil(measure(ctx, label, font, 0)) + 4 + ic + gap + pad * 2), h = size * 2;
    var x = W / 2 - w / 2, y = cy - h / 2, ink = green ? "#ffffff" : "#10231c";
    ctx.save();
    ctx.shadowColor = green ? "rgba(32,164,100,.4)" : "rgba(217,178,108,.45)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 6;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = green ? cssGradient(ctx, x, y, w, h, 135, [[0, "#2bbd76"], [1, "#178a52"]])
      : cssGradient(ctx, x, y, w, h, 135, [[0, "#f8e6b8"], [0.5, GOLD], [1, "#c48d47"]]);
    ctx.fill();
    ctx.restore();
    ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(x, y, w, 2);
    ctx.restore();
    if (domain) strokeIcon(ctx, "link", x + pad, cy - ic / 2, ic, ink, 2.4);
    text(ctx, label, { x: x + pad + ic + gap, top: y, h: h, size: size, weight: 800, family: fam, align: "left", color: ink, maxW: w - pad * 2 - ic - gap + 2 });
  };

  /* Any emoji at the end of a line, with its space. */
  function noEmoji(s) { return String(s || "").replace(/\s*(?:\p{Extended_Pictographic}|️|‍|\p{Emoji_Modifier})+\s*$/u, "").trim(); }

  /* The pointing-hand emoji at the end of the Onyx lines give way to drawn icons. */
  function noHandEmoji(s) { return String(s || "").replace(/\s*(\uD83D[\uDC46\uDC47](\uD83C[\uDFFB-\uDFFF])?)\s*$/, "").trim(); }

  /* Onyx's button: the name card's cream and gold edge, a gold link icon,
     dark ink. */
  Reel.prototype.drawCreamPill = function (ctx, cy, size, label) {
    if (!size) { this.drawMockPill(ctx, cy, label); return; }
    var fam = familyFor(label), font = fontStr(800, size, fam);
    var ic = size * 0.85, pad = size * 0.8, gap = size * 0.32, rtl = RTL_RE.test(label);
    var w = Math.min(W - 120, Math.ceil(measure(ctx, label, font, 0)) + 4 + ic + gap + pad * 2), h = size * 2;
    var x = W / 2 - w / 2, y = cy - h / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = "#fbf8f1"; ctx.fill();
    ctx.restore();
    rr(ctx, x + 1.5, y + 1.5, w - 3, h - 3, h / 2 - 1.5); ctx.strokeStyle = "rgba(196,141,71,.85)"; ctx.lineWidth = 3; ctx.stroke();
    var ix = rtl ? x + w - pad - ic : x + pad, tx = rtl ? x + pad : x + pad + ic + gap;
    strokeIcon(ctx, "link", ix, cy - ic / 2, ic, "#8a6424", 2.4);
    text(ctx, label, { x: tx, top: y, h: h, size: size, weight: 800, family: fam, align: "left", color: "#10231c", maxW: w - pad * 2 - ic - gap + 2 });
  };

  /* The mockup's button (248-696 x 1366-1461 at 941 wide), scaled to PILL_K
     around its centre: cream, a 2 px gold edge, a gold link icon, dark text. */
  var PILL_K = 0.65;
  Reel.prototype.drawMockPill = function (ctx, cy, label) {
    var k = PILL_K * MK, h = 95 * k, ic = 37 * k, gap = (351 - 329) * k, pad = (292 - 248) * k;
    var ts = sizeForWidth(ctx, 700, F_UI, "Link in profile bio", 295 * k);
    var tw = Math.min(inkWidth(ctx, 700, ts, familyFor(label), label, 0), W - 200);
    var w = pad * 2 + ic + gap + tw + 4, x = W / 2 + (472 - 470.5) * MK - w / 2, y = cy - h / 2, rtl = RTL_RE.test(label);
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
    rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = "#f9f4e8"; ctx.fill();
    ctx.restore();
    rr(ctx, x + 1, y + 1, w - 2, h - 2, h / 2 - 1); ctx.strokeStyle = "#e3b77e"; ctx.lineWidth = 2; ctx.stroke();
    var ix = rtl ? x + w - pad - ic : x + pad;
    strokeIcon(ctx, "link", ix, cy - ic / 2, ic, "#a5762f", 2.6);
    var tcx = rtl ? x + pad + tw / 2 : x + pad + ic + gap + tw / 2;
    drawInk(ctx, label, { cx: tcx, cy: cy, size: ts, weight: 700, color: "#141414", maxW: W - 200 });
  };

  /* A line of text with a drawn gold down-arrow after it (before it, in RTL). */
  Reel.prototype.drawLineWithArrow = function (ctx, str, top, h, size, color) {
    var fam = familyFor(str), font = fontStr(600, size, fam), rtl = RTL_RE.test(str);
    var ic = size * 0.9, gap = size * 0.35, maxW = 820 - ic - gap;
    var tw = Math.min(measure(ctx, str, font, 0), maxW), total = tw + gap + ic;
    var left = W / 2 - total / 2;
    var tx = rtl ? left + ic + gap : left, ix = rtl ? left : left + tw + gap;
    text(ctx, str, { x: tx, top: top, h: h, size: size, weight: 600, family: fam, align: "left", color: color, maxW: maxW, minScale: 0.7 });
    strokeIcon(ctx, "down", ix, top + (h - ic) / 2, ic, GOLD, 2.6);
  };

  /* The fewest lines (up to maxLines) at the largest size that fits maxW. */
  function fitBlock(ctx, str, weight, family, size, minSize, maxW, maxLines, maxH, oneLineK) {
    var words = String(str || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return { lines: [], size: size };
    var lhK = family === F_DEV ? 1.45 : 1.18;
    /* One line if it fits at oneLineK of the size or more: short phrases
       should not break for a word (or an emoji) left over. */
    if (oneLineK) {
      var one = Math.min(size, size * maxW / measure(ctx, words.join(" "), fontStr(weight, size, family), 0));
      if (one >= size * oneLineK) return { lines: [words.join(" ")], size: Math.floor(one) };
    }
    for (; ; size -= 2) {
      var font = fontStr(weight, size, family), lines = [], cur = "";
      for (var i = 0; i < words.length; i++) {
        var next = cur ? cur + " " + words[i] : words[i];
        if (cur && measure(ctx, next, font, 0) > maxW) { lines.push(cur); cur = words[i]; } else cur = next;
      }
      lines.push(cur);
      var wide = lines.some(function (l) { return measure(ctx, l, font, 0) > maxW; });
      var tall = maxH && lines.length * size * lhK > maxH;
      if ((lines.length <= maxLines && !wide && !tall) || size <= minSize) return { lines: lines, size: size };
    }
  }

  function familyFor(str) { return RTL_RE.test(str) ? F_DEV : F_UI; }

  /* A block of centred lines, vertically centred in [top, top + h]. */
  function drawBlock(ctx, str, o) {
    var fam = o.family || familyFor(str);
    var b = fitBlock(ctx, str, o.weight, fam, o.size, o.minSize || o.size * 0.5, o.maxW, o.maxLines || 2, o.h, o.oneLineK);
    var lh = b.size * (fam === F_DEV ? 1.45 : 1.18), y = o.top + (o.h - lh * b.lines.length) / 2;
    b.lines.forEach(function (l, i) {
      text(ctx, l, { x: o.cx || W / 2, top: y + i * lh, h: lh, size: b.size, weight: o.weight, family: fam, align: "center",
        color: o.color, maxW: o.maxW, minScale: 0.6 });
    });
    return b;
  }

  Reel.prototype.followText = function (s) {
    var f = this.cfg.follow || {};
    /* A long name already fills the card; the hook then speaks of "this dhikr". */
    if (s === f.hook && f.hookLong && /\{name\}/.test(s) && this.lt.length > 20) s = f.hookLong;
    return String(s || "").replace(/\{n\}/g, this.fmt(this.cfg.count)).replace(/\{name\}/g, this.lt)
      .replace(/\{d\}/g, this.fmt(f.day || 1)).replace(/\s+/g, " ").trim();
  };

  Reel.prototype.paintFollowBg = function (ctx) {
    ctx.fillStyle = "#030605"; ctx.fillRect(0, 0, W, H);
    var g = ctx.createRadialGradient(W / 2, 1050, 0, W / 2, 1050, 900);
    g.addColorStop(0, "rgba(23,112,94,.30)"); g.addColorStop(0.55, "rgba(23,112,94,.08)"); g.addColorStop(1, "rgba(23,112,94,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.55)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  };

  Reel.prototype.drawDayPill = function (ctx, cy, k) {
    var f = this.cfg.follow || {};
    if (!(f.day > 0) || !f.dayText) return;
    var label = this.followText(f.dayText);
    var size = 34 * k, font = fontStr(800, size, familyFor(label));
    var w = measure(ctx, label, font, RTL_RE.test(label) ? 0 : 1.5 * k) + 56 * k, h = 66 * k;
    rr(ctx, W / 2 - w / 2, cy - h / 2, w, h, h / 2);
    ctx.fillStyle = cssGradient(ctx, W / 2 - w / 2, cy - h / 2, w, h, 135, [[0, "#f8e6b8"], [0.5, GOLD], [1, "#c48d47"]]);
    ctx.fill();
    text(ctx, label, { x: W / 2, top: cy - h / 2, h: h, size: size, weight: 800, family: familyFor(label), ls: RTL_RE.test(label) ? 0 : 1.5 * k,
      align: "center", color: "#10231c" });
  };

  Reel.prototype.buildFollow = function (ctx) {
    var f = this.cfg.follow || {}, d = this.cfg.dhikr;
    if (this.onyx) { this.buildOnyx(ctx); return; }
    this.paintFollowBg(ctx);
    this.drawDayPill(ctx, FL.day, 1);

    /* The hook: why to stay, in one or two lines. */
    var hook = this.followText(f.hook);
    if (hook) {
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 20;
      drawBlock(ctx, hook, { top: FL.hookTop, h: FL.hookH, size: 68, minSize: 40, weight: 800, maxW: 900, maxLines: 2, color: "#ffffff" });
      ctx.restore();
    }

    this.drawNameCard(ctx, FL.cardTop, FL.cardH);

    /* Where to go next: a line, and the website as a button, all film long. */
    var site = this.followText(f.site);
    if (site) drawBlock(ctx, site, { top: FL.siteTop, h: FL.siteH, size: 42, minSize: 28, weight: 700, maxW: 760, maxLines: 1, color: "rgba(255,255,255,.92)" });
    this.drawSitePill(ctx, FL.pill, 44);
  };

  /* The name card: white, the Arabic large, the reading under it. */
  Reel.prototype.drawNameCard = function (ctx, ct, ch) {
    var d = this.cfg.dhikr, cx = 80, cw = W - 160;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
    rr(ctx, cx, ct, cw, ch, 36); ctx.fillStyle = "#fbf8f1"; ctx.fill();
    ctx.restore();
    rr(ctx, cx + 1.5, ct + 1.5, cw - 3, ch - 3, 34.5); ctx.strokeStyle = "rgba(196,141,71,.55)"; ctx.lineWidth = 3; ctx.stroke();
    var reading = this.same ? d.t : this.lt;
    /* The Arabic and its reading shrink together until both fit the card. */
    var arab, alh, rb, rlh, blockH;
    for (var top = 104; ; top -= 4) {
      arab = fitBlock(ctx, d.n, 700, F_DEV, top, 40, cw - 90, 2);
      alh = arab.size * 1.45;
      rb = fitBlock(ctx, reading, 700, familyFor(reading), Math.min(50, Math.max(28, arab.size * 0.5)), 24, cw - 90, 2);
      rlh = rb.size * 1.25;
      blockH = alh * arab.lines.length + 6 + rlh * rb.lines.length;
      if (blockH <= ch - 36 || top <= 44) break;
    }
    var y = ct + (ch - blockH) / 2;
    arab.lines.forEach(function (l) {
      text(ctx, l, { x: W / 2, top: y, h: alh, size: arab.size, weight: 700, family: F_DEV, align: "center", color: "#10231c", maxW: cw - 90 });
      y += alh;
    });
    y += 6;
    rb.lines.forEach(function (l) {
      text(ctx, l, { x: W / 2, top: y, h: rlh, size: rb.size, weight: 700, family: familyFor(l), align: "center", color: "#8a6424", maxW: cw - 90 });
      y += rlh;
    });
  };

  /* Bead k of the string, s pixels along it from the centre slot: a gentle
     arch, tilted to rise to the right. */
  function beadPoint(s) {
    var R = 1700, a = s / R, tilt = -10 * Math.PI / 180;
    var x = R * Math.sin(a), y = R * (1 - Math.cos(a));
    return [W / 2 + x * Math.cos(tilt) - y * Math.sin(tilt), FL.beadY + x * Math.sin(tilt) + y * Math.cos(tilt)];
  }

  Reel.prototype.drawFollow = function (t, ctx) {
    var cfg = this.cfg, c = this.countAt(t);
    var tapT = c > 0 ? this.taps[c - 1] : -10, since = t - tapT;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (this.onyx) {
      ctx.drawImage(this.LA, 0, 0);
      this.drawOnyx(ctx, t, c, since);
      return;
    }
    ctx.drawImage(this.LA, 0, 0);
    var done = c >= cfg.count, sinceDone = t - this.lastTap;

    /* The count: big, rolling up on each tap, gold once the tasbih is done. */
    var big = this.fmt(c), tail = " / " + this.fmt(cfg.count);
    var bs = big.length > 3 ? 210 : 270, ts = 84;
    var bFont = fontStr(700, bs, F_DISPLAY), tFont = fontStr(600, ts, F_DISPLAY);
    var bw = measure(ctx, big, bFont, -bs * 0.03), tw = measure(ctx, tail, tFont, 0);
    var left = W / 2 - (bw + tw) / 2;
    var roll = c > 0 && since < 0.22 ? easeOut(since / 0.22) : 1;
    var bm = fontMetrics(ctx, bFont), tm = fontMetrics(ctx, tFont);
    var base = FL.countTop + FL.countH / 2 + bs * 0.36;
    if (done && sinceDone >= 0) {
      var gp = Math.min(1, sinceDone / 0.5);
      var gl = ctx.createRadialGradient(W / 2, FL.countTop + FL.countH / 2, 0, W / 2, FL.countTop + FL.countH / 2, 420);
      gl.addColorStop(0, "rgba(224,187,118," + (0.28 * gp).toFixed(3) + ")"); gl.addColorStop(1, "rgba(224,187,118,0)");
      ctx.fillStyle = gl; ctx.fillRect(0, FL.countTop - 200, W, FL.countH + 400);
    }
    ctx.globalAlpha = roll;
    text(ctx, big, { x: left, top: base - bm.asc + bs * 0.3 * (1 - roll), size: bs, weight: 700, ls: -bs * 0.03, family: F_DISPLAY,
      align: "left", color: done ? GOLD : "#ffffff" });
    ctx.globalAlpha = 1;
    text(ctx, tail, { x: left + bw, top: base - tm.asc, size: ts, weight: 600, family: F_DISPLAY, align: "left", color: "rgba(255,255,255,.5)" });

    /* "+1" floats off the count on every tap. */
    if (c > 0 && since < 0.6 && !done) {
      var pp = easeOut(since / 0.6);
      ctx.globalAlpha = 1 - pp;
      text(ctx, "+1", { x: left + bw + tw / 2, top: FL.countTop + 70 - 60 * pp, size: 60, weight: 800, family: F_UI, align: "center", color: GOLD });
      ctx.globalAlpha = 1;
    }

    /* How far through: a thin bar that fills with the count. */
    var pw = 560, px = W / 2 - pw / 2, py = FL.countTop + FL.countH + 8;
    var prog = Math.min(1, (c - 1 + (c > 0 && since < 0.3 ? easeOut(since / 0.3) : 1)) / cfg.count);
    if (c === 0) prog = 0;
    rr(ctx, px, py, pw, 10, 5); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill();
    if (prog > 0) {
      rr(ctx, px, py, Math.max(10, pw * prog), 10, 5);
      ctx.fillStyle = cssGradient(ctx, px, py, pw, 10, 90, [[0, "#3fa58a"], [1, GOLD]]); ctx.fill();
    }

    /* The beads: the string slides one bead to the left on every count; the
       counted ones are jade. */
    var pos = c > 0 && since < 0.3 ? (c - 1) + easeOut(since / 0.3) : c;
    ctx.save();
    ctx.beginPath();
    for (var s = -620; s <= 620; s += 20) {
      var q = beadPoint(s);
      if (s === -620) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
    }
    ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
    var first = Math.floor(pos) - 6, lastI = Math.floor(pos) + 6;
    for (var i = first; i <= lastI; i++) {
      var off = (i - pos) * FB_PITCH;
      if (Math.abs(off) > 600) continue;
      var p = beadPoint(off);
      var near = Math.max(0, 1 - Math.abs(off) / FB_PITCH);
      var dd = FB_D * (1 + 0.1 * near);
      var gsh = ctx.createRadialGradient(p[0], p[1] + dd * 0.35, 0, p[0], p[1] + dd * 0.35, dd * 0.75);
      gsh.addColorStop(0, "rgba(0,0,0,.55)"); gsh.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gsh; ctx.fillRect(p[0] - dd, p[1] - dd, dd * 2, dd * 2.2);
      var spr = i >= 0 && i < c ? this.fsprites.on : this.fsprites.off;
      ctx.drawImage(spr, p[0] - dd / 2, p[1] - dd / 2, dd, dd);
    }

    /* The end: an invitation to comment, over everything. */
    if (this.cta && t >= this.ctaAt) {
      ctx.globalAlpha = easeOut(Math.min(1, (t - this.ctaAt) / 0.35));
      ctx.drawImage(this.LD, 0, 0);
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- Onyx: the black reel, built to the user's mockup (2026-10-14) ----------
     Every position, size and colour below was measured off that mockup
     (941x1672, scaled by 1080/941 to 1080x1920). Font sizes are derived at run
     time from the mockup's own text widths or heights, so the reference text
     lands on the same pixels, and other names and languages take the same
     scale. Black background; counted beads black, waiting beads ivory, gold
     spacer beads on a gold thread. */
  var MK = 1080 / 941;
  function mk(v) { return v * MK; }
  /* Beads: counted 107.6 px, waiting 105.6 px, ~122 px apart. */
  var OB_D = 107, OB_PITCH = 122, OB_SPACER = 15;
  var OB_DY = 0;
  /* The thread: Catmull-Rom through the mockup's bead centres and thread
     points; P_FRONT is the first counted bead, P_WAIT the first waiting one. */
  var ONYX_PTS = [[-420, 1720], [0, 1507], [138, 1422], [244.5, 1373.8], [355.8, 1325.6], [528, 1270], [666, 1230], [775.9, 1214.3],
    [896.4, 1189], [1018, 1171.8], [1500, 1120]];
  var P_FRONT = 4, P_WAIT = 7, ONYX_STEPS = 40;
  var onyxPath = null;
  function buildOnyxPath() {
    if (onyxPath) return onyxPath;
    var pts = [], P = ONYX_PTS;
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      for (var k = 0; k < ONYX_STEPS; k++) {
        var u = k / ONYX_STEPS, u2 = u * u, u3 = u2 * u;
        pts.push([0, 1].map(function (j) {
          return 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3);
        }));
      }
    }
    pts.push(P[P.length - 1].slice());
    pts.forEach(function (p) { p[1] += OB_DY; });
    var cum = [0];
    for (var n = 1; n < pts.length; n++) cum.push(cum[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]));
    return (onyxPath = { pts: pts, cum: cum, front: cum[P_FRONT * ONYX_STEPS], wait: cum[P_WAIT * ONYX_STEPS] });
  }
  function onyxAt(s) {
    var o = buildOnyxPath(), cum = o.cum, lo = 0, hi = cum.length - 1;
    if (s <= 0) return o.pts[0];
    if (s >= cum[hi]) return o.pts[hi];
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    var k = (s - cum[lo]) / (cum[hi] - cum[lo]);
    return [o.pts[lo][0] + (o.pts[hi][0] - o.pts[lo][0]) * k, o.pts[lo][1] + (o.pts[hi][1] - o.pts[lo][1]) * k];
  }

  /* The mockup's colours. */
  var MC = { day: "#cfae72", dayLine: "rgba(201,172,112,.8)", hook: "#fbf8f0", card: "#faf6ea", cardEdge: "#c59d69",
    arabic: "#121212", reading: "#b1823a", count: "#f8f5ec", slash: "#c9c9c4", free: "#f7f7f2", arrow: "#e2bf84",
    pill: "#f9f4e8", pillEdge: "#e3b77e", pillText: "#141414", pillIcon: "#a5762f", foot: "#8b8b86", footLine: "rgba(147,138,113,.85)",
    thread: "#e3cfa8" };

  /* A font size from a reference string's measured ink width, or a cap height. */
  var calibCache = {};
  function inkWidth(ctx, weight, size, family, str, ls) {
    ctx.save(); ctx.font = fontStr(weight, size, family);
    if (hasLetterSpacing) ctx.letterSpacing = (ls || 0) + "px";
    var m = ctx.measureText(str);
    ctx.restore();
    return m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  }
  function sizeForWidth(ctx, weight, family, ref, w) {
    var k = weight + "|" + family + "|" + ref + "|" + w;
    if (!calibCache[k]) calibCache[k] = 100 * w / inkWidth(ctx, weight, 100, family, ref, 0);
    return calibCache[k];
  }
  function sizeForCap(ctx, weight, family, capH) {
    var k = weight + "|" + family + "|cap|" + capH;
    if (!calibCache[k]) {
      ctx.save(); ctx.font = fontStr(weight, 100, family);
      var a = ctx.measureText("H").actualBoundingBoxAscent;
      ctx.restore();
      calibCache[k] = 100 * capH / a;
    }
    return calibCache[k];
  }
  /* Draws str with its ink box centred on cx and, unless a baseline is given,
     on cy; shrunk to maxW. */
  function drawInk(ctx, str, o) {
    if (!str) return null;
    var size = o.size, fam = o.family || familyFor(str), rtl = RTL_RE.test(str), m, bw, ls = 0;
    ctx.save();
    for (;;) {
      ls = o.ls && !rtl && hasLetterSpacing ? o.ls * size / o.size : 0;
      ctx.font = fontStr(o.weight, size, fam);
      if (hasLetterSpacing) ctx.letterSpacing = ls + "px";
      ctx.direction = rtl ? "rtl" : "ltr"; ctx.textAlign = "left";
      m = ctx.measureText(str); bw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
      if (!o.maxW || bw <= o.maxW || size < 12) break;
      size *= o.maxW / bw * 0.995;
    }
    ctx.textBaseline = "alphabetic";
    /* Measured and drawn with the same direction and left alignment, so the
       ink box offsets hold for Arabic as for Latin. */
    var x = o.cx - bw / 2 + m.actualBoundingBoxLeft;
    var y = o.baseline != null ? o.baseline : o.cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillStyle = o.color;
    ctx.fillText(str, x, y);
    ctx.restore();
    return { w: bw, left: o.cx - bw / 2, right: o.cx + bw / 2, size: size };
  }

  /* Black, a soft grey light from the top and a faint haze behind the count. */
  Reel.prototype.paintBlackBg = function (ctx) {
    ctx.fillStyle = "#060606"; ctx.fillRect(0, 0, W, H);
    var g = ctx.createRadialGradient(540, -60, 0, 540, -60, 900);
    g.addColorStop(0, "rgba(255,255,255,.085)"); g.addColorStop(0.5, "rgba(255,255,255,.035)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var g2 = ctx.createRadialGradient(540, 980, 0, 540, 980, 420);
    g2.addColorStop(0, "rgba(255,255,255,.06)"); g2.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
    var v = ctx.createRadialGradient(540, 960, 600, 540, 960, 1250);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.6)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  };

  /* The beads, drawn: glossy black, ivory (its colours sampled off the
     mockup: top #fbf0dd-#f4e3c2, middle #e1c399, bottom #c9a878-#a68553), and
     the small gold spacer. */
  function beadSprite(kind, d) {
    var px = Math.ceil(d * 2), r = px / 2, c = document.createElement("canvas");
    c.width = c.height = px;
    var g = c.getContext("2d"), b;
    g.beginPath(); g.arc(r, r, r - 0.5, 0, Math.PI * 2); g.clip();
    if (kind === "black") {
      b = g.createRadialGradient(r * 0.72, r * 0.6, 0, r, r, r);
      b.addColorStop(0, "#3a3a3c"); b.addColorStop(0.35, "#141415"); b.addColorStop(0.8, "#040404"); b.addColorStop(1, "#151516");
      g.fillStyle = b; g.fillRect(0, 0, px, px);
      var lr = g.createRadialGradient(r * 1.35, r * 1.45, r * 0.1, r * 1.35, r * 1.45, r * 0.75);
      lr.addColorStop(0, "rgba(255,255,255,.14)"); lr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = lr; g.fillRect(0, 0, px, px);
      g.save(); g.translate(r * 0.62, r * 0.5); g.rotate(-0.6); g.scale(1, 0.62);
      var hi = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.32);
      hi.addColorStop(0, "rgba(255,255,255,.95)"); hi.addColorStop(0.35, "rgba(255,255,255,.45)"); hi.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = hi; g.beginPath(); g.arc(0, 0, r * 0.32, 0, Math.PI * 2); g.fill(); g.restore();
    } else if (kind === "ivory") {
      b = g.createLinearGradient(0, 0, 0, px);
      b.addColorStop(0, "#fbf3e2"); b.addColorStop(0.3, "#f6e8cc"); b.addColorStop(0.5, "#e6cba2"); b.addColorStop(0.68, "#cba77a");
      b.addColorStop(0.85, "#b18c59"); b.addColorStop(1, "#c7aa7e");
      g.fillStyle = b; g.fillRect(0, 0, px, px);
      var sh = g.createRadialGradient(r, r, r * 0.55, r, r, r);
      sh.addColorStop(0, "rgba(90,60,20,0)"); sh.addColorStop(1, "rgba(90,60,20,.28)");
      g.fillStyle = sh; g.fillRect(0, 0, px, px);
      g.save(); g.translate(r * 0.7, r * 0.5); g.scale(1, 0.7);
      var h2 = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
      h2.addColorStop(0, "rgba(255,255,255,.75)"); h2.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = h2; g.beginPath(); g.arc(0, 0, r * 0.45, 0, Math.PI * 2); g.fill(); g.restore();
    } else {
      b = g.createRadialGradient(r * 0.7, r * 0.6, 0, r, r, r);
      b.addColorStop(0, "#fff4e2"); b.addColorStop(0.35, "#e6bb7c"); b.addColorStop(0.75, "#a8742e"); b.addColorStop(1, "#6b3f0f");
      g.fillStyle = b; g.fillRect(0, 0, px, px);
    }
    return c;
  }

  Reel.prototype.buildOnyx = function (ctx) {
    var f = this.cfg.follow || {}, d = this.cfg.dhikr;
    this.paintBlackBg(ctx);
    /* The thread, drawn once; the beads and spacers sit on it per frame. */
    var o = buildOnyxPath(), site0 = this.siteStyle;
    if (!site0) {
      ctx.save();
      ctx.beginPath();
      o.pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.translate(0, 2); ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 5; ctx.stroke();
      ctx.translate(0, -2); ctx.strokeStyle = MC.thread; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.restore();
    }

    /* DAY 1, letter-spaced, between two thin gold rules. */
    if (f.day > 0 && f.dayText) {
      var dl = this.followText(f.dayText), dlU = RTL_RE.test(dl) ? dl : dl.toUpperCase();
      var ds = sizeForCap(ctx, 500, F_UI, mk(24));
      var dls = (mk(115) - inkWidth(ctx, 500, ds, F_UI, "DAY 1", 0)) / 4;
      var di = drawInk(ctx, dlU, { cx: mk(469.5), cy: mk(205), size: ds, weight: 500, ls: dls, color: MC.day, maxW: 600 });
      var half = di.w / 2, len = mk(359) - mk(292);
      ctx.fillStyle = MC.dayLine;
      ctx.fillRect(mk(469.5) - half - (mk(412) - mk(359)) - len, mk(205.5), len, 1.8);
      ctx.fillRect(mk(469.5) + half + (mk(583) - mk(527)), mk(205.5), len, 1.8);
    }

    /* The hook, in the serif, on two lines as the mockup sets it. */
    var hook = noEmoji(this.followText(f.hook)).replace(/'/g, "’");
    if (hook) {
      var fam = familyFor(hook) === F_DEV ? F_DEV : F_DISPLAY;
      var hs = sizeForWidth(ctx, 500, F_DISPLAY, "SubhanAllah together", mk(659));
      var hb = fitBlock(ctx, hook, 500, fam, hs, hs * 0.6, mk(666), 2);
      var bases = hb.lines.length > 1 ? [mk(317), mk(393)] : [mk(357)];
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 3;
      hb.lines.forEach(function (l, i) {
        drawInk(ctx, l, { cx: hb.lines.length > 1 ? [mk(474), mk(482.5)][i] : mk(478), baseline: bases[i], size: hb.size, weight: 500, family: fam, color: MC.hook, maxW: mk(800) });
      });
      ctx.restore();
    }

    /* The name card (Onyx only: the website counter has its own name row). */
    if (!site0) {
      var cx0 = mk(87), cy0 = mk(445), cw = mk(856) - mk(87), ch = mk(670) - mk(445), cr = mk(22);
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
      rr(ctx, cx0, cy0, cw, ch, cr); ctx.fillStyle = MC.card; ctx.fill();
      ctx.restore();
      rr(ctx, cx0 + 1.2, cy0 + 1.2, cw - 2.4, ch - 2.4, cr - 1.2); ctx.strokeStyle = MC.cardEdge; ctx.lineWidth = 2.4; ctx.stroke();
      var as = sizeForWidth(ctx, 700, F_DEV, "سُبْحَانَ ٱللَّٰهِ", mk(351));
      drawInk(ctx, d.n, { cx: mk(472.5), cy: mk(522.5), size: as, weight: 700, family: F_DEV, color: MC.arabic, maxW: cw - mk(70) });
      var reading = this.same ? d.t : this.lt;
      var rs = sizeForWidth(ctx, 600, F_UI, "SubhanAllah", mk(273));
      drawInk(ctx, reading, { cx: mk(471.5), cy: mk(627), size: rs, weight: 600, color: MC.reading, maxW: cw - mk(70) });
    }

    /* The line to the button, and its arrow. */
    var site = noHandEmoji(this.followText(f.site));
    if (site) {
      var fs = sizeForWidth(ctx, 400, F_UI, "Free online tasbih counter", mk(410));
      var fi = drawInk(ctx, site, { cx: mk(451), cy: mk(1333.5), size: fs, weight: 400, color: MC.free, maxW: mk(560) });
      var ax = RTL_RE.test(site) ? fi.left - mk(21) - mk(20) : fi.right + mk(21);
      ctx.save(); ctx.translate(ax, mk(1321)); ctx.scale(mk(20) / 16, mk(27) / 22);
      ctx.strokeStyle = MC.arrow; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(8, 1); ctx.lineTo(8, 21); ctx.moveTo(2, 15); ctx.lineTo(8, 21); ctx.lineTo(14, 15); ctx.stroke();
      ctx.restore();
    }
    this.drawSitePill(ctx, mk(1413.5), 0);

    /* The address, quiet, between two rules. */
    var dom = "tasbihcounts.com";
    var fts = sizeForCap(ctx, 400, F_UI, mk(13.5));
    var fls = (mk(259) - inkWidth(ctx, 400, fts, F_UI, dom, 0)) / (dom.length - 1);
    var foot = drawInk(ctx, dom, { cx: mk(470.5), cy: mk(1525.5), size: fts, weight: 400, ls: fls, color: MC.foot });
    ctx.fillStyle = MC.footLine;
    ctx.fillRect(foot.left - mk(32) - mk(53), mk(1527), mk(53), 1.6);
    ctx.fillRect(foot.right + mk(32), mk(1527), mk(53), 1.6);
  };

  /* The website counter's band, in card units (the site's own 396-wide card):
     from just above the name/rank row (166) to just under the Today line
     (its values end at 662, the rule under them is at 675), and wide enough
     for the tassel that hangs past the card's left edge. */
  var SITE_X0 = -36, SITE_X1 = 432, SITE_Y0 = 156, SITE_Y1 = 668;
  /* Where it sits in the reel: between the invitation and the line to the
     button, centred. */
  var SITE_TOP = 498, SITE_BOTTOM = 1478, SITE_MAXW = 900, SITE_R = 40, SITE_PAD = 30;

  Reel.prototype.drawSiteCounter = function (ctx, t) {
    var s = this.sub;
    s.draw(t);
    var sx = s.ox + SITE_X0 * s.sc, sy = s.oy + SITE_Y0 * s.sc;
    var sw = (SITE_X1 - SITE_X0) * s.sc, sh = (SITE_Y1 - SITE_Y0) * s.sc;
    /* The box is the website's own card: its surface, a 1px border in its
       border colour, round corners, and some air above the name/rank row and
       below the Today line so nothing sits on the edge. */
    var k = Math.min(SITE_MAXW / sw, (SITE_BOTTOM - SITE_TOP - SITE_PAD * 2) / sh);
    var dw = sw * k, dh = sh * k, bh = dh + SITE_PAD * 2;
    var dx = (W - dw) / 2, by = SITE_TOP + (SITE_BOTTOM - SITE_TOP - bh) / 2, dy = by + SITE_PAD;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
    rr(ctx, dx, by, dw, bh, SITE_R); ctx.fillStyle = s.K.surface; ctx.fill();
    ctx.restore();
    ctx.save();
    rr(ctx, dx, by, dw, bh, SITE_R); ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(s.canvas, sx, sy, sw, sh, dx, dy, dw, dh);
    ctx.restore();
    rr(ctx, dx + 1, by + 1, dw - 2, bh - 2, SITE_R - 1);
    ctx.strokeStyle = s.K.border; ctx.lineWidth = 2; ctx.stroke();
  };

  Reel.prototype.drawOnyx = function (ctx, t, c, since) {
    var cfg = this.cfg, o = buildOnyxPath(), gap = o.wait - o.front, self = this;
    var done = c >= cfg.count, sinceDone = t - this.lastTap;
    if (this.siteStyle) {
      this.drawSiteCounter(ctx, t);
      if (this.cta && t >= this.ctaAt) {
        ctx.globalAlpha = easeOut(Math.min(1, (t - this.ctaAt) / 0.35));
        ctx.drawImage(this.LD, 0, 0);
        ctx.globalAlpha = 1;
      }
      return;
    }

    /* The count: two digits at least, its cap height the mockup's. */
    var pad = String(c).length < 2 ? "0" + c : String(c);
    var big = this.digits(pad);
    var bs = sizeForCap(ctx, 800, F_UI, mk(178)) * (big.length > 2 ? 0.82 : 1);
    var roll = c > 0 && since < 0.22 ? easeOut(since / 0.22) : 1;
    ctx.save();
    ctx.globalAlpha = roll;
    ctx.shadowColor = "rgba(255,255,255,.12)"; ctx.shadowBlur = 40;
    drawInk(ctx, big, { cx: mk(467.5), cy: mk(815) + 30 * (1 - roll), size: bs, weight: 800, color: done ? GOLD : MC.count });
    ctx.restore();
    var ss = sizeForWidth(ctx, 500, F_UI, "/ 33", mk(86));
    drawInk(ctx, "/ " + this.fmt(cfg.count), { cx: mk(472), cy: mk(958), size: ss, weight: 500, color: MC.slash });
    if (done && sinceDone >= 0 && sinceDone < 0.9) {
      var bp = easeOut(sinceDone / 0.9);
      ctx.globalAlpha = 0.6 * (1 - bp);
      ctx.beginPath(); ctx.arc(W / 2, mk(815), 200 + 160 * bp, 0, Math.PI * 2);
      ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* The beads. Bead k: counted ones from the front leftwards, the waiting
       ones from the gap's far end rightwards; the bead of the last count
       crosses the gap as the counted ones step aside. A gold spacer sits half
       a pitch either side of every bead. */
    var f = c > 0 && since < 0.3 ? easeInOut(since / 0.3) : 1;
    var from = Math.max(0, c - 10), to = Math.min(cfg.count - 1, c + 8), end = o.cum[o.cum.length - 1];
    var beads = [];
    for (var k = from; k <= to; k++) {
      var s;
      if (k < c - 1) s = o.front - (c - 2 - k + f) * OB_PITCH;
      else if (k === c - 1) s = o.front + gap * (1 - f);
      else s = o.wait + (k - c + 1 - (c > 0 ? f : 1)) * OB_PITCH;
      if (c === 0) s = o.wait + k * OB_PITCH;
      beads.push([s, k < c]);
    }
    beads.forEach(function (b) {
      [-1, 1].forEach(function (side) {
        var s2 = b[0] + side * OB_PITCH / 2;
        if (s2 < 0 || s2 > end) return;
        var q = onyxAt(s2);
        ctx.drawImage(self.spacerSprite, q[0] - OB_SPACER / 2, q[1] - OB_SPACER / 2, OB_SPACER, OB_SPACER);
      });
    });
    beads.forEach(function (b) {
      if (b[0] < 0 || b[0] > end) return;
      var p = onyxAt(b[0]);
      if (p[0] < -OB_D || p[0] > W + OB_D) return;
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
      ctx.drawImage(b[1] ? self.onSprite : self.oneSprite, p[0] - OB_D / 2, p[1] - OB_D / 2, OB_D, OB_D);
      ctx.restore();
    });

    if (this.cta && t >= this.ctaAt) {
      ctx.globalAlpha = easeOut(Math.min(1, (t - this.ctaAt) / 0.35));
      ctx.drawImage(this.LD, 0, 0);
      ctx.globalAlpha = 1;
    }
  };

  Reel.prototype.buildOnyxEnd = function (ctx) {
    var f = this.cfg.follow || {}, d = this.cfg.dhikr;
    this.paintBlackBg(ctx);
    var logo = this.assets.logo;
    if (logo) { var lh0 = 68, lw = logo.width * lh0 / logo.height; ctx.imageSmoothingQuality = "high"; ctx.drawImage(logo, W / 2 - lw / 2, 330, lw, lh0); }
    /* No emoji on the end card: they render as yellow cartoon glyphs. */
    var end = noEmoji(this.followText(f.end));
    if (end) drawBlock(ctx, end, { top: 450, h: 160, size: 92, minSize: 50, weight: 800, maxW: 900, maxLines: 1, oneLineK: 0.5,
      color: function (x, ty, w, th) { var g = ctx.createLinearGradient(0, ty, 0, ty + th); g.addColorStop(0, "#fff7e2"); g.addColorStop(1, GOLD); return g; } });
    drawBlock(ctx, d.n, { top: 620, h: 120, size: 70, minSize: 36, weight: 700, family: F_DEV, maxW: 860, maxLines: 1, color: "#ffffff" });
    drawBlock(ctx, this.fmt(this.cfg.count) + " × " + (this.same ? d.t : this.lt) + " ✓", { top: 740, h: 70, size: 42, minSize: 26, weight: "italic 500",
      family: F_DISPLAY, maxW: 860, maxLines: 1, color: "rgba(255,255,255,.62)" });
    var sub = this.followText(f.endSub);
    if (sub) drawBlock(ctx, sub, { top: 950, h: 100, size: 50, minSize: 30, weight: 800, maxW: 940, maxLines: 1, color: "#ffffff" });
    this.drawSitePill(ctx, 1150, 56);
    if (f.day > 0 && f.dayText) {
      var dl = this.followText(f.dayText);
      text(ctx, RTL_RE.test(dl) ? dl : dl.toUpperCase(), { x: W / 2, top: 1290, h: 50, size: 34, weight: 700, ls: RTL_RE.test(dl) ? 0 : 6,
        family: familyFor(dl), align: "center", color: "rgba(255,255,255,.45)" });
    }
  };

  Reel.prototype.buildFollowEnd = function (ctx) {
    var f = this.cfg.follow || {}, d = this.cfg.dhikr;
    if (this.onyx) { this.buildOnyxEnd(ctx); return; }
    this.paintFollowBg(ctx);
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,.06)";
    for (var i = 0; i < 33; i++) {
      var a = -Math.PI / 2 + (i * Math.PI * 2) / 33;
      ctx.beginPath(); ctx.arc(W / 2 + Math.cos(a) * 455, 900 + Math.sin(a) * 455, 15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    /* The brand, the finished tasbih, then the way to the website. */
    var logo = this.assets.logo;
    if (logo) { var lh0 = 72, lw = logo.width * lh0 / logo.height; ctx.imageSmoothingQuality = "high"; ctx.drawImage(logo, W / 2 - lw / 2, 300, lw, lh0); }
    var end = this.followText(f.end);
    if (end) drawBlock(ctx, end, { top: 420, h: 170, size: 96, minSize: 52, weight: 800, maxW: 900, maxLines: 1, oneLineK: 0.5,
      color: function (x, ty, w, th) { var g = ctx.createLinearGradient(0, ty, 0, ty + th); g.addColorStop(0, "#fff7e2"); g.addColorStop(1, GOLD); return g; } });
    var done = this.fmt(this.cfg.count) + " × " + (this.same ? d.t : this.lt) + " ✓";
    drawBlock(ctx, d.n, { top: 600, h: 130, size: 76, minSize: 36, weight: 700, family: F_DEV, maxW: 860, maxLines: 1, color: "#ffffff" });
    drawBlock(ctx, done, { top: 730, h: 80, size: 44, minSize: 28, weight: 700, maxW: 860, maxLines: 1, color: "rgba(255,255,255,.7)" });
    var sub = this.followText(f.endSub);
    if (sub) drawBlock(ctx, sub, { top: 900, h: 150, size: 56, minSize: 34, weight: 800, maxW: 900, maxLines: 2, color: "#ffffff" });
    this.drawSitePill(ctx, 1150, 60);
    var bio = (f.domain || "").trim() ? this.followText(f.bio) : "";
    if (bio) drawBlock(ctx, bio, { top: 1250, h: 80, size: 46, minSize: 30, weight: 700, maxW: 860, maxLines: 1, color: GOLD });
    this.drawDayPill(ctx, 1420, 1.1);
  };

  /* ---------- Website ring (2026-10-30) ----------
     After the viral "say it with me" dhikr reels: one counter, nothing else.
     The ring is the website's own (the Full screen card drawn off screen at
     this reel's scale and cropped), so a viewer who opens the site finds the
     same thing. Above it the name; under it a line that changes as the count
     goes, so the viewer stays to the end. */
  /* The counter's band in card units, as on the website from the name/rank
     row down to the Today line (the tassel hangs past the card's left edge),
     its scale (as wide as the frame allows) and where its top sits in the
     reel; the changing line at the top, the "Link in profile bio" button
     under the counter, both clear of Instagram's own bars. */
  var RG = { y0: 156, y1: 668, k: 2.3, top: 483, msg: 200, name: 330, reading: 428, link: 1745 };
  /* The line over the counter, per language: steps[i] = [from what share of
     the count, text]; then "Only {left} left" for the last five, and the
     finished line. {n} the count, {left} what is left, {name} the dhikr. */
  var RING_TEXT = {
    en: { steps: [[0, "Say it with me · {n} times"], [0.1, "Allah sees you. Count all {n} with me"], [0.3, "Don't scroll away. Every count is written"],
      [0.5, "Halfway there. Keep going"], [0.7, "Stay till {n}. Finish what you started"]],
      left: "Only {left} left…", done: "MashaAllah! {n} × {name} ✓" },
    ar: { steps: [[0, "قلها معي · {n} مرة"], [0.1, "الله يراك. عُدّ معي حتى {n}"], [0.3, "لا تمرّر الآن. كل تسبيحة تُكتب لك"],
      [0.5, "وصلت إلى المنتصف. واصل"], [0.7, "ابقَ حتى {n}. أكمل ما بدأت"]],
      left: "بقي {left} فقط…", done: "ما شاء الله! {n} × {name} ✓" },
    id: { steps: [[0, "Ucapkan bersamaku · {n} kali"], [0.1, "Allah melihatmu. Hitung sampai {n} bersamaku"], [0.3, "Jangan scroll dulu. Setiap hitungan dicatat"],
      [0.5, "Sudah setengah jalan. Lanjutkan"], [0.7, "Bertahan sampai {n}. Selesaikan yang kamu mulai"]],
      left: "Tinggal {left} lagi…", done: "MasyaAllah! {n} × {name} ✓" },
    ur: { steps: [[0, "میرے ساتھ پڑھیں · {n} بار"], [0.1, "اللہ آپ کو دیکھ رہا ہے۔ میرے ساتھ {n} تک گنیں"], [0.3, "ابھی اسکرول نہ کریں۔ ہر گنتی لکھی جاتی ہے"],
      [0.5, "آدھا ہو گیا۔ جاری رکھیں"], [0.7, "{n} تک رکیں۔ جو شروع کیا اسے مکمل کریں"]],
      left: "صرف {left} باقی…", done: "ماشاءاللہ! {n} × {name} ✓" },
    tr: { steps: [[0, "Benimle söyle · {n} kez"], [0.1, "Allah seni görüyor. {n} kez benimle say"], [0.3, "Geçme. Her sayı yazılıyor"],
      [0.5, "Yarıya geldin. Devam et"], [0.7, "Sonuna kadar kal. Başladığını bitir"]],
      left: "Sadece {left} kaldı…", done: "Maşallah! {n} × {name} ✓" },
    bn: { steps: [[0, "আমার সাথে বলুন · {n} বার"], [0.1, "আল্লাহ আপনাকে দেখছেন। আমার সাথে {n} বার গুনুন"], [0.3, "স্ক্রল করবেন না। প্রতিটি গণনা লেখা হচ্ছে"],
      [0.5, "অর্ধেক হয়ে গেছে। চালিয়ে যান"], [0.7, "{n} পর্যন্ত থাকুন। শুরু করা কাজ শেষ করুন"]],
      left: "আর মাত্র {left}টি বাকি…", done: "মাশাআল্লাহ! {n} × {name} ✓" },
    ms: { steps: [[0, "Sebut bersama saya · {n} kali"], [0.1, "Allah melihatmu. Kira {n} kali bersama saya"], [0.3, "Jangan skrol lagi. Setiap kiraan dicatat"],
      [0.5, "Sudah separuh. Teruskan"], [0.7, "Tunggu hingga {n}. Habiskan apa yang dimulakan"]],
      left: "Tinggal {left} lagi…", done: "MasyaAllah! {n} × {name} ✓" },
    fr: { steps: [[0, "Dis-le avec moi · {n} fois"], [0.1, "Allah te voit. Compte jusqu'à {n} avec moi"], [0.3, "Ne fais pas défiler. Chaque compte est écrit"],
      [0.5, "À mi-chemin. Continue"], [0.7, "Reste jusqu'à {n}. Termine ce que tu as commencé"]],
      left: "Plus que {left}…", done: "MashaAllah ! {n} × {name} ✓" },
    de: { steps: [[0, "Sprich es mit mir · {n}×"], [0.1, "Allah sieht dich. Zähl mit mir bis {n}"], [0.3, "Bleib hier. Jede Zählung wird notiert"],
      [0.5, "Halbzeit. Mach weiter"], [0.7, "Bleib bis {n}. Beende, was du begonnen hast"]],
      left: "Nur noch {left}…", done: "MashaAllah! {n} × {name} ✓" },
    ru: { steps: [[0, "Повторяйте со мной · {n} раз"], [0.1, "Аллах видит вас. Считайте со мной до {n}"], [0.3, "Не листайте. Каждый счёт записывается"],
      [0.5, "Половина пройдена. Продолжайте"], [0.7, "Останьтесь до {n}. Завершите начатое"]],
      left: "Осталось всего {left}…", done: "МашаАллах! {n} × {name} ✓" },
    hi: { steps: [[0, "मेरे साथ पढ़ें · {n} बार"], [0.1, "अल्लाह आपको देख रहा है। मेरे साथ {n} तक गिनें"], [0.3, "स्क्रॉल न करें। हर गिनती लिखी जा रही है"],
      [0.5, "आधा हो गया। जारी रखें"], [0.7, "{n} तक रुकें। जो शुरू किया उसे पूरा करें"]],
      left: "बस {left} बाक़ी…", done: "माशाअल्लाह! {n} × {name} ✓" },
    es: { steps: [[0, "Dilo conmigo · {n} veces"], [0.1, "Allah te ve. Cuenta hasta {n} conmigo"], [0.3, "No deslices. Cada cuenta queda escrita"],
      [0.5, "Vas por la mitad. Sigue"], [0.7, "Quédate hasta {n}. Termina lo que empezaste"]],
      left: "Solo quedan {left}…", done: "¡MashaAllah! {n} × {name} ✓" }
  };
  /* What the name means, in the reel's language, after its reading. Arabic
     reads the name itself, so it has none. */
  var MEANING = {
    en: { subhanallah: "Glory be to Allah", alhamdulillah: "All praise is for Allah", allahuakbar: "Allah is the Greatest",
      astaghfirullah: "I seek forgiveness from Allah", lailahaillallah: "There is no god but Allah",
      subhanallahiwabihamdihi: "Glory be to Allah and His is the praise", subhanallahilazeem: "Glory be to Allah, the Magnificent" },
    id: { subhanallah: "Maha Suci Allah", alhamdulillah: "Segala puji bagi Allah", allahuakbar: "Allah Maha Besar",
      astaghfirullah: "Aku memohon ampun kepada Allah", lailahaillallah: "Tiada Tuhan selain Allah" },
    ur: { subhanallah: "اللہ پاک ہے", alhamdulillah: "تمام تعریفیں اللہ کے لیے ہیں", allahuakbar: "اللہ سب سے بڑا ہے",
      astaghfirullah: "میں اللہ سے معافی مانگتا ہوں", lailahaillallah: "اللہ کے سوا کوئی معبود نہیں" },
    tr: { subhanallah: "Allah her eksiklikten münezzehtir", alhamdulillah: "Hamd Allah'a mahsustur", allahuakbar: "Allah en büyüktür",
      astaghfirullah: "Allah'tan bağışlanma dilerim", lailahaillallah: "Allah'tan başka ilah yoktur" },
    bn: { subhanallah: "আল্লাহ পবিত্র", alhamdulillah: "সকল প্রশংসা আল্লাহর", allahuakbar: "আল্লাহ সর্বশ্রেষ্ঠ",
      astaghfirullah: "আমি আল্লাহর কাছে ক্ষমা চাই", lailahaillallah: "আল্লাহ ছাড়া কোনো ইলাহ নেই" },
    ms: { subhanallah: "Maha Suci Allah", alhamdulillah: "Segala puji bagi Allah", allahuakbar: "Allah Maha Besar",
      astaghfirullah: "Aku memohon ampun kepada Allah", lailahaillallah: "Tiada Tuhan melainkan Allah" },
    fr: { subhanallah: "Gloire à Allah", alhamdulillah: "Louange à Allah", allahuakbar: "Allah est le plus Grand",
      astaghfirullah: "Je demande pardon à Allah", lailahaillallah: "Il n'y a de dieu qu'Allah" },
    de: { subhanallah: "Gepriesen sei Allah", alhamdulillah: "Alles Lob gebührt Allah", allahuakbar: "Allah ist der Größte",
      astaghfirullah: "Ich bitte Allah um Vergebung", lailahaillallah: "Es gibt keinen Gott außer Allah" },
    ru: { subhanallah: "Пречист Аллах", alhamdulillah: "Хвала Аллаху", allahuakbar: "Аллах Велик",
      astaghfirullah: "Прошу прощения у Аллаха", lailahaillallah: "Нет божества, кроме Аллаха" },
    hi: { subhanallah: "अल्लाह पाक है", alhamdulillah: "सारी तारीफ़ अल्लाह के लिए है", allahuakbar: "अल्लाह सबसे बड़ा है",
      astaghfirullah: "मैं अल्लाह से माफ़ी माँगता हूँ", lailahaillallah: "अल्लाह के सिवा कोई माबूद नहीं" },
    es: { subhanallah: "Gloria a Allah", alhamdulillah: "Alabado sea Allah", allahuakbar: "Allah es el más Grande",
      astaghfirullah: "Pido perdón a Allah", lailahaillallah: "No hay más dios que Allah" }
  };

  Reel.prototype.ringText = function (s, left) {
    return String(s || "").replace(/\{n\}/g, this.fmt(this.cfg.count)).replace(/\{left\}/g, this.fmt(left || 0))
      .replace(/\{name\}/g, this.same ? this.cfg.dhikr.t : this.lt);
  };

  Reel.prototype.buildRingReel = function () {
    var cfg = this.cfg, k = RG.k;
    var subCv = document.createElement("canvas");
    subCv.width = W; subCv.height = H;
    this.sub = new Reel(subCv, Object.assign({}, cfg, { layout: "card", cta: false, follow: null, congrats: false, bubbles: false,
      cardFit: { sc: k, ox: W / 2 - SCX * k, oy: RG.top - RG.y0 * k } }), this.assets);
    K = this.K;
    this.bandY = Math.floor(this.sub.oy + RG.y0 * k);
    this.bandH = Math.ceil((RG.y1 - RG.y0) * k);
    this.RT = RING_TEXT[cfg.lang] || RING_TEXT.en;
    this.LA = this.layer(); this.buildRingTop(this.LA.getContext("2d"));
    if (this.cta) { this.LD = this.layer(); this.buildRingEnd(this.LD.getContext("2d")); }
  };

  /* The page: the card's surface, the site's background colour fading in at
     the very top and bottom. */
  Reel.prototype.paintRingBg = function (ctx) {
    ctx.fillStyle = K.surface; ctx.fillRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, 520);
    g.addColorStop(0, K.bg); g.addColorStop(1, hexA(K.bg, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 520);
    var b = ctx.createLinearGradient(0, H - 300, 0, H);
    b.addColorStop(0, hexA(K.bg, 0)); b.addColorStop(1, K.bg);
    ctx.fillStyle = b; ctx.fillRect(0, H - 300, W, 300);
  };

  Reel.prototype.buildRingTop = function (ctx) {
    var cfg = this.cfg, d = cfg.dhikr;
    this.paintRingBg(ctx);
    /* The name, then its reading and meaning on one line, over the counter. */
    drawBlock(ctx, d.n, { top: RG.name, h: 112, size: 78, minSize: 44, weight: 700, family: F_DEV, maxW: 900, maxLines: 1, color: K.accentInk });
    var mean = ((MEANING[cfg.lang] || {})[d.id]) || "";
    var reading = (this.same ? d.t : this.lt) + (mean ? " · " + mean : "");
    drawBlock(ctx, reading, { top: RG.reading, h: 46, size: 34, minSize: 24, weight: 600, maxW: 900, maxLines: 1, color: K.fg });
  };

  /* The line under the ring for count c: which step it is, and since when. */
  Reel.prototype.ringMsg = function (c) {
    var cfg = this.cfg, n = cfg.count, left = n - c;
    if (c >= n) return { key: "done", str: this.ringText(this.RT.done), from: this.lastTap };
    if (n >= 15 && left <= 5) return { key: "left" + left, str: this.ringText(this.RT.left, left), from: this.taps[c - 1], pop: true };
    var steps = this.RT.steps, i = 0;
    for (var j = 0; j < steps.length; j++) if (c >= Math.ceil(steps[j][0] * n)) i = j;
    var at = Math.ceil(steps[i][0] * n);
    return { key: "s" + i, str: this.ringText(steps[i][1]), from: at > 0 ? this.taps[at - 1] : 0 };
  };

  Reel.prototype.drawRingMsg = function (ctx, t, c) {
    var m = this.ringMsg(c), since = t - m.from;
    /* A new line fades in; "Only N left" only pops as N changes. */
    var a = m.pop && this.cfg.count - c < 5 ? 1 : easeOut(Math.min(1, Math.max(0, since) / 0.35));
    var pop = m.pop && since < 0.3 ? 1 + 0.08 * (1 - easeOut(since / 0.3)) : 1;
    var done = m.key === "done";
    var size = 42, fam = familyFor(m.str);
    var b = fitBlock(ctx, m.str, 700, fam, size, 28, 840, 1, 0, 0.6);
    var font = fontStr(700, b.size, fam);
    var w = Math.min(W - 100, measure(ctx, m.str, font, 0) + 84), h = b.size * 2.1;
    var cy = RG.msg + 16 * (1 - a);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, cy); ctx.scale(pop, pop); ctx.translate(-W / 2, -cy);
    ctx.shadowColor = "rgba(" + K.glow + ",.25)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    rr(ctx, W / 2 - w / 2, cy - h / 2, w, h, h / 2);
    ctx.fillStyle = done ? cssGradient(ctx, W / 2 - w / 2, cy - h / 2, w, h, 135, [[0, K.accentHover], [0.55, K.accent], [1, K.warm]]) : K.accentSoft;
    ctx.fill();
    ctx.shadowColor = "transparent";
    if (!done) { rr(ctx, W / 2 - w / 2 + 1, cy - h / 2 + 1, w - 2, h - 2, h / 2 - 1); ctx.strokeStyle = K.accentLine; ctx.lineWidth = 2; ctx.stroke(); }
    text(ctx, m.str, { x: W / 2, top: cy - h / 2, h: h, size: b.size, weight: 700, family: fam, align: "center",
      color: done ? K.onAccent : K.accentInk, maxW: w - 60 });
    ctx.restore();
  };

  Reel.prototype.drawRingReel = function (t, ctx) {
    var c = this.countAt(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.LA, 0, 0);
    this.sub.draw(t);
    K = this.K;
    /* The band fades in over its top rows, so the halo's edge leaves no line. */
    var bc = this.bandCv || (this.bandCv = document.createElement("canvas"));
    bc.width = W; bc.height = this.bandH;
    var bg = bc.getContext("2d");
    bg.drawImage(this.sub.canvas, 0, this.bandY, W, this.bandH, 0, 0, W, this.bandH);
    var fade = bg.createLinearGradient(0, 0, 0, this.bandH);
    fade.addColorStop(0, "rgba(0,0,0,0)"); fade.addColorStop(26 / this.bandH, "rgba(0,0,0,1)"); fade.addColorStop(1, "rgba(0,0,0,1)");
    bg.globalCompositeOperation = "destination-in";
    bg.fillStyle = fade; bg.fillRect(0, 0, W, this.bandH);
    bg.globalCompositeOperation = "source-over";
    ctx.drawImage(bc, 0, this.bandY);
    this.drawRingMsg(ctx, t, c);
    this.drawRingLink(ctx, t);
    if (this.cta && t >= this.ctaAt) {
      ctx.globalAlpha = easeOut(Math.min(1, (t - this.ctaAt) / 0.35));
      ctx.drawImage(this.LD, 0, 0);
      ctx.globalAlpha = 1;
    }
  };

  /* "Link in profile bio" as a plain line under the counter that blinks on
     for 1.5 s every 3.5 s, so it keeps catching the eye without a button. */
  var LINK_EVERY = 3.5, LINK_ON = 1.5, LINK_FADE = 0.25;
  Reel.prototype.drawRingLink = function (ctx, t) {
    var label = noHandEmoji(this.followText((this.cfg.follow || {}).bio)) || "Link in profile bio";
    var p = t % LINK_EVERY;
    if (p >= LINK_ON) return;
    var a = Math.min(1, p / LINK_FADE, (LINK_ON - p) / LINK_FADE);
    ctx.save();
    ctx.globalAlpha = easeInOut(Math.max(0, a));
    text(ctx, label, { x: W / 2, top: RG.link - 24, h: 48, size: 34, weight: 700, family: familyFor(label), align: "center", color: K.accentInk, maxW: 900 });
    ctx.restore();
  };

  /* The end: the finished tasbih, then the way to the website. */
  Reel.prototype.buildRingEnd = function (ctx) {
    var cfg = this.cfg, f = cfg.follow || {}, d = cfg.dhikr, dark = cfg.theme === "heritage";
    this.paintRingBg(ctx);
    var logo = dark ? this.assets.logo : this.assets.logoInk || this.assets.logo;
    if (logo) { var lh = 64, lw = logo.width * lh / logo.height; ctx.imageSmoothingQuality = "high"; ctx.drawImage(logo, W / 2 - lw / 2, 360, lw, lh); }
    var end = noEmoji(this.followText(f.end)) || "MashaAllah!";
    drawBlock(ctx, end, { top: 470, h: 170, size: 104, minSize: 52, weight: 800, maxW: 900, maxLines: 1, oneLineK: 0.5,
      color: function (x, ty, w, th) { return cssGradient(ctx, W / 2 - 400, ty, 800, th, 100, [[0, K.accentHover], [0.45, K.accent], [1, K.warm]]); } });
    drawBlock(ctx, d.n, { top: 650, h: 130, size: 84, minSize: 40, weight: 700, family: F_DEV, maxW: 860, maxLines: 1, color: K.accentInk });
    drawBlock(ctx, this.fmt(cfg.count) + " × " + (this.same ? d.t : this.lt) + " ✓", { top: 780, h: 70, size: 44, minSize: 28, weight: 700,
      maxW: 860, maxLines: 1, color: K.muted });
    var sub = this.followText(f.endSub);
    if (sub) drawBlock(ctx, sub, { top: 1000, h: 130, size: 52, minSize: 32, weight: 800, maxW: 900, maxLines: 2, color: K.fg });
    var label = noHandEmoji(this.followText(f.bio)) || "Link in profile bio";
    this.drawCreamPill(ctx, 1220, 46, label);
  };

  /* Every character the reel will draw, per face, so the fonts can be fetched
     (Google Fonts serves each script as its own file) before the first frame. */
  Reel.textNeeds = function (cfg) {
    var S = window.REEL_DATA.strings[cfg.lang], hero = window.REEL_DATA.hero[cfg.lang], hd = cfg.header || {};
    var lbl = ((window.REEL_DATA.nameLabels || {})[cfg.lang] || {})[cfg.dhikr.id] || "";
    var fl = cfg.follow || {};
    var rt = RING_TEXT[cfg.lang] || RING_TEXT.en;
    var ringUi = [rt.left, rt.done, ((MEANING[cfg.lang] || {})[cfg.dhikr.id]) || ""]
      .concat(rt.steps.map(function (s) { return s[1]; })).join(" ");
    var ui = [ringUi, hero.h1, hero.sub, hero.sub.toUpperCase(), cfg.dhikr.t, lbl, hd.domain, hd.headline, hd.cta,
      fl.hook, fl.hookLong, fl.site, fl.end, fl.endSub, fl.bio, fl.dayText, fl.domain, " / × ✓ +1"]
      .concat(cfg.bottomLines)
      .concat(Object.keys(S).map(function (k) { return S[k] || ""; }))
      .concat(Object.keys(S).map(function (k) { return (S[k] || "").toUpperCase(); }))
      .join(" ") + " 0123456789:#✓…—.,KM ";
    var digits = "0123456789:.,#KM" + (NATIVE[cfg.lang] || "");
    return { ui: ui, dev: cfg.dhikr.n + " " + hero.h1 + " " + hero.sub + " " + (hd.headline || "") + " " +
      [fl.hook, fl.hookLong, fl.site, fl.end, fl.endSub, fl.bio, fl.dayText].join(" "), digits: digits };
  };

  Reel.W = W; Reel.H = H;
  Reel.themes = THEMES;
  window.Reel = Reel;
})();

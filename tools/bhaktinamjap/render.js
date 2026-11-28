/*
 * Nam jap reel renderer.
 *
 * Draws one frame of the reel at any moment t, onto a 1080x1920 canvas. Every
 * frame is a pure function of t and the settings, so the export can step
 * through time at an exact 60 fps however slow the device is: nothing is
 * screen-recorded and no frame can be dropped.
 *
 * The card is the site's mobile counter, redrawn. Every box, colour and font
 * size below was measured off bhaktinamjap.com at a 412px phone width
 * (getBoundingClientRect / getComputedStyle, 2026-10-10), in the card's own
 * CSS pixels: the card is 396 x 788 and is scaled into the middle band.
 */
(function () {
  "use strict";

  var W = 1080, H = 1920;
  /* The stats, controls and modes sit DY lower than on the site, so the tassel
     clears the TODAY label instead of brushing it. */
  var DY = 14;
  /* The Devanagari heading is a 35px line, so on this site everything from the
     name bar down sits HY lower than on Tasbih Counts (measured: 109 vs 92.4). */
  var HY = 16.6;
  var CARD_W = 396, CARD_H = 788 + DY + HY;
  /* Top to bottom: the 15% header, the card band, a 10% foot. The 5% clear
     strip above the header was taken out (2026-10-10); the card keeps the size
     it had in a 70% band and is centred in the 75% it has now. */
  var TOP_CLEAR = 0, HEAD_END = 0.15, FOOT_START = 0.90, CARD_BAND = 0.70;

  /* The site's default Prabhat theme and its neutral dark Shyam (counter.css
     §1 and §4d), checked against getComputedStyle on the live page. */
  var THEMES = {
    light: {
      bg: "#fdf8f0", surface: "#ffffff", sunken: "#f4ecdd",
      fg: "#1f1a14", muted: "#5c5145", subtle: "#766a5c", onAccent: "#ffffff",
      accent: "#b0561d", accentHover: "#944815", accentInk: "#a85018",
      accentSoft: "#fbeee1", accentLine: "#e6cba7",
      warm: "#9b2c2c", border: "#ece0cd", gold: "#d4a017",
      digit: "#3c2719", /* color-mix(in oklab, --fg 78%, --accent) */
      beadShade: "74,52,32", glow: "176,86,29",
      shadowSm: "rgba(31,26,20,.05)", shadowCard: "rgba(31,26,20,.07)",
      bead: "sandal", beadOn: "rudra", tail: "tail"
    },
    dark: {
      bg: "#0d0e11", surface: "#191a1e", sunken: "#121316",
      fg: "#f1f1f4", muted: "#a6a7af", subtle: "#8a8b94", onAccent: "#160f04",
      accent: "#e3ac57", accentHover: "#efbe72", accentInk: "#e3ac57",
      accentSoft: "#231c11", accentLine: "#443719",
      warm: "#e0705f", border: "#26272c", gold: "#d4a017",
      digit: "#efe2d3",
      beadShade: "0,0,0", glow: "227,172,87",
      shadowSm: "rgba(0,0,0,.5)", shadowCard: "rgba(0,0,0,.5)",
      bead: "sandalDim", beadOn: "rudraLit", tail: "tailLit"
    }
  };
  var K = THEMES.light;
  var CTA_SECONDS = 2;
  /* The tap feedback (the ring's ripple, the button's press) — off in the reels. */
  var TAP_EFFECT = false;

  var F_UI = '"Inter","Noto Sans Devanagari",system-ui,sans-serif';
  var F_DISPLAY = '"Literata","Tiro Devanagari Hindi",Georgia,serif';
  var F_DEV = '"Tiro Devanagari Hindi","Noto Sans Devanagari",serif';

  var RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
  var NATIVE = {};
  var INTL = { en: "en-IN" };

  /* Icon paths, straight from the counter markup (24-unit viewBox; the lotus
     is 64x36). */
  var P = {
    full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
    undo: "M9 14L4 9l5-5M4 9h9a6 6 0 010 12h-3",
    target: "M12 4a8 8 0 100 16 8 8 0 000-16zm0 5a3 3 0 100 6 3 3 0 000-6z",
    reset: "M4 4v6h6M20 20v-6h-6M20 9A8 8 0 006 5.3M4 15a8 8 0 0014 3.7",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    chevron: "M8 10l4 4 4-4",
    crown: "M3 7.4l5 3.3 4-6.2 4 6.2 5-3.3-1.7 9.9a1 1 0 01-1 .8H5.7a1 1 0 01-1-.8L3 7.4z",
    lotusC: "M32 4c-5 5-7.5 11-7.5 17S27 31 32 34c5-3 7.5-7 7.5-13S37 9 32 4zM24.7 14.5C19.5 12.5 14 13 10 15c1 8 6 16 22 19M39.3 14.5c5.2-2 10.7-1.5 14.7.5-1 8-6 16-22 19",
    lotusW: "M10.2 20.5C6.5 20 3.5 21 2 22c2.5 7 11 11.5 30 12M53.8 20.5c3.7-.5 6.7.5 8.2 1.5-2.5 7-11 11.5-30 12",
    link: "M10 14a4.5 4.5 0 006.4 0l3.2-3.2a4.5 4.5 0 00-6.4-6.4l-1.1 1.1M14 10a4.5 4.5 0 00-6.4 0l-3.2 3.2a4.5 4.5 0 006.4 6.4l1.1-1.1",
    arrow: "M7 17L17 7M9 7h8v8"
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

  /* The rank as the counter prints it: shortened past four digits. */
  function rankText(n, digits) {
    if (!(n > 0)) return "—";
    n = Math.round(n);
    var s = n < 10000 ? String(n)
      : n < 100000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K"
      : n < 1000000 ? Math.round(n / 1000) + "K"
      : n < 10000000 ? (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M"
      : Math.round(n / 1000000) + "M";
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

    var top = H * HEAD_END, band = H * (FOOT_START - HEAD_END);
    var pad = 14;
    this.sc = Math.min((H * CARD_BAND - pad * 2) / CARD_H, (W - 48) / CARD_W);
    this.ox = (W - CARD_W * this.sc) / 2;
    this.oy = top + (band - CARD_H * this.sc) / 2;

    /* cfg.taps: the count times when they follow a naam recording (one per
       naam sung); otherwise one every cfg.interval. */
    this.taps = [];
    if (cfg.taps && cfg.taps.length >= cfg.count) this.taps = cfg.taps.slice(0, cfg.count);
    else for (var i = 1; i <= cfg.count; i++) this.taps.push(i * cfg.interval);
    this.lastTap = this.taps[this.taps.length - 1] || 0;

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
    this.cta = this.full && cfg.cta !== false;
    this.ctaAt = this.lastTap + cfg.hold;
    this.duration = this.ctaAt + (this.cta ? CTA_SECONDS : 0);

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

  /* The heading and the card's own box use the card's top; everything from the
     name bar down uses toCard, which is HY lower, so the coordinates below are
     the same ones measured on Tasbih Counts. */
  Reel.prototype.toHead = function (ctx) { ctx.setTransform(this.sc, 0, 0, this.sc, this.ox, this.oy); };
  Reel.prototype.toCard = function (ctx) { ctx.setTransform(this.sc, 0, 0, this.sc, this.ox, this.oy + HY * this.sc); };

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
      var dv = count % 2 === 0;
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
    this.beadR = Math.min((Math.PI * 45 / 33) * 1.0687, (Math.PI * 45 / this.n) * 1.045);
    this.sprites = { off: this.sprite(this.assets[K.bead]), on: this.sprite(this.assets[K.beadOn]) };
    this.LA = this.layer(); this.buildBase(this.LA.getContext("2d"));
    this.LB = this.layer(); this.buildRing(this.LB.getContext("2d"));
    this.LC = this.layer(); this.buildCenter(this.LC.getContext("2d"));
    if (this.cta) { this.LD = this.layer(); this.buildCta(this.LD.getContext("2d")); }
  };

  Reel.prototype.sprite = function (img) {
    var px = Math.ceil(this.beadR * 2 * 3.34 * this.sc * 1.5);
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
    var end = full ? H : H * HEAD_END, saffron = this.cfg.header.style !== "black";
    if (saffron) {
      var g = ctx.createLinearGradient(0, 0, 0, end);
      g.addColorStop(0, "#0a0402"); g.addColorStop(0.45, "#1d0c04"); g.addColorStop(1, "#3d1a08");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, end);
      /* Full screen (the call to action) the glow sits behind the centred type. */
      var gy = full ? H * 0.5 : end * 0.78, gr = full ? 900 : 620;
      var r = ctx.createRadialGradient(W / 2, gy, 0, W / 2, gy, gr);
      r.addColorStop(0, "rgba(196,76,10,.42)"); r.addColorStop(1, "rgba(196,76,10,0)");
      ctx.fillStyle = r; ctx.fillRect(0, 0, W, end);
      var g2 = full ? H * 0.62 : end;
      var r2 = ctx.createRadialGradient(W / 2, g2, 0, W / 2, g2, full ? 520 : 360);
      r2.addColorStop(0, "rgba(227,172,87,.18)"); r2.addColorStop(1, "rgba(227,172,87,0)");
      ctx.fillStyle = r2; ctx.fillRect(0, 0, W, end);
      /* A strung-bead ornament, faint, behind the type. */
      ctx.save();
      ctx.beginPath(); ctx.rect(0, H * TOP_CLEAR, W, end - H * TOP_CLEAR); ctx.clip();
      ctx.fillStyle = "rgba(240,200,140,.07)";
      for (var i = 0; i < 26; i++) {
        var a = Math.PI * (0.06 + 0.88 * i / 25);
        ctx.beginPath(); ctx.arc(W / 2 - Math.cos(a) * 610, end * 1.55 - Math.sin(a) * 560, 9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, end);
    }
    var line = ctx.createLinearGradient(0, 0, W, 0);
    var tone = saffron ? "236,190,120" : "255,255,255";
    line.addColorStop(0, "rgba(" + tone + ",0)"); line.addColorStop(0.5, "rgba(" + tone + "," + (saffron ? 0.7 : 0.22) + ")"); line.addColorStop(1, "rgba(" + tone + ",0)");
    ctx.fillStyle = line; ctx.fillRect(0, end - 2, W, 2);
  };

  Reel.prototype.paintFoot = function (ctx) {
    var y = H * FOOT_START, saffron = this.cfg.header.style !== "black";
    if (saffron) {
      var g = ctx.createLinearGradient(0, y, 0, H);
      g.addColorStop(0, "#3d1a08"); g.addColorStop(1, "#0a0402");
      ctx.fillStyle = g;
    } else ctx.fillStyle = "#000";
    ctx.fillRect(0, y, W, H - y);
    var line = ctx.createLinearGradient(0, 0, W, 0);
    var tone = saffron ? "236,190,120" : "255,255,255";
    line.addColorStop(0, "rgba(" + tone + ",0)"); line.addColorStop(0.5, "rgba(" + tone + "," + (saffron ? 0.7 : 0.22) + ")"); line.addColorStop(1, "rgba(" + tone + ",0)");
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
    var arabicHead = /[ऀ-ॿ]/.test(headline);
    var self = this;

    function plan(k) {
      var p = { k: k, items: [], total: 0 };
      if (logo) p.items.push({ kind: "logo", h: 58 * k, gap: 16 * k });
      if (headline) {
        var size = 66 * k, font = fontStr(arabicHead ? 400 : 800, size, arabicHead ? F_DEV : F_UI);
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
          text(ctx, it.lines[i], { x: W / 2, top: y + i * it.lh, h: it.lh, size: it.size, weight: arabicHead ? 400 : 800,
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
          var ink = kind === "domain" ? "#fdf0e2" : "#10231c";
          var iconFirst = !rtl;
          var ix = iconFirst ? x + it.pad : x + w - it.pad - it.ic;
          var tx = iconFirst ? ix + it.ic + 12 * p.k : x + it.pad;
          ctx.save();
          if (rtl && kind === "cta") { ctx.translate(ix * 2 + it.ic, 0); ctx.scale(-1, 1); }
          strokeIcon(ctx, kind === "domain" ? "link" : "arrow", ix, y + (it.ph - it.ic) / 2, it.ic, kind === "domain" ? "#f3c38f" : "#10231c", 2.4);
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

    this.toHead(ctx);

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
    text(ctx, hero.h1, { x: 198, top: 17, h: 35, size: 28, weight: 400, family: F_DEV, align: "center", color: h1grad, maxW: 364, minScale: 0.6 });
    var sub = hero.sub.toUpperCase();
    var subLs = RTL_RE.test(sub) ? 0 : 1.61;
    var subFont = fontStr(700, 11.5, F_UI);
    var sw = Math.min(measure(ctx, sub, subFont, subLs), 352);
    var pw = sw + 26;
    rr(ctx, 198 - pw / 2, 58, pw, 27, 13.5);
    ctx.fillStyle = K.accentSoft; ctx.fill();
    ctx.strokeStyle = K.accentLine; ctx.lineWidth = 1;
    rr(ctx, 198 - pw / 2 + 0.5, 58.5, pw - 1, 26, 13); ctx.stroke();
    text(ctx, sub, { x: 198, top: 62, h: 18.98, size: 11.5, weight: 700, ls: subLs, align: "center", color: K.accentInk, maxW: 352, minScale: 0.6 });

    this.toCard(ctx);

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
    var dvText = ellipsize(ctx, d.n, dvFont, 0, 119);
    var dvW = measure(ctx, dvText, dvFont, 0);
    var dvRight = 343;
    text(ctx, dvText, { x: this.rtl ? CARD_W - dvRight : dvRight, top: 106.9, h: 27, size: 18, family: F_DEV, align: this.rtl ? "left" : "right", color: K.accentInk });
    var titleMax = (dvRight - dvW - 12) - 69;
    text(ctx, d.t, { x: this.rtl ? CARD_W - 69 : 69, top: 110.7, h: 19.4, size: 15.5, weight: 600, align: this.rtl ? "right" : "left", color: K.fg, maxW: titleMax, minScale: 0.8 });

    /* The rank pill is drawn per frame (it moves when the mala is banked); its
       width is fixed here from the wider of its two values. */
    var smallFont = fontStr(400, 9, F_UI), valFont = fontStr(700, 14, F_UI);
    var r0 = rankText(this.rank0, this.digits.bind(this)), r1 = rankText(this.rank1, this.digits.bind(this));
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
    var val = rankText(moved ? this.rank1 : this.rank0, this.digits.bind(this));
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
    var SUMERU = 152.6 * Math.PI / 180;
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
    ctx.translate(sx(-3.32), sy(89.58)); ctx.rotate(-13 * Math.PI / 180); ctx.scale(9.27 * U, 13.11 * U);
    ctx.globalAlpha = 0.4;
    var ts = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    ts.addColorStop(0, "rgba(" + K.beadShade + ",.17)");
    ts.addColorStop(0.55, "rgba(" + K.beadShade + ",.11)");
    ts.addColorStop(1, "rgba(" + K.beadShade + ",0)");
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fillStyle = ts; ctx.fill();
    ctx.restore();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.assets[K.tail], sx(-13.83), sy(62.65), 23.40 * U, 39.93 * U);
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
    text(ctx, S.of + " " + this.fmt(this.cfg.count), { x: SCX, top: 394.8, h: 15.23, size: 12.69, weight: 500, align: "center", color: K.fg, maxW: 200 });
    text(ctx, S.r + " " + this.fmt(1), { x: SCX, top: 411.3, h: 12.94, size: 10.35, align: "center", color: K.muted, maxW: 200 });

    /* The lotus over the number, as on the site's larger ring. */
    ctx.save();
    ctx.translate(173, 264.4); ctx.scale(50.1 / 64, 50.1 / 64);
    ctx.globalAlpha = 0.45; ctx.strokeStyle = K.accent; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke(path("lotusC")); ctx.stroke(path("lotusW"));
    ctx.restore();

    /* The lotus divider. */
    var lg = ctx.createLinearGradient(110.2, 0, 183.7, 0);
    lg.addColorStop(0, hexA(K.accentLine, 0)); lg.addColorStop(1, K.accentLine);
    ctx.fillStyle = lg; ctx.fillRect(110.2, 436.2, 73.5, 1);
    var rg = ctx.createLinearGradient(212.3, 0, 285.8, 0);
    rg.addColorStop(0, K.accentLine); rg.addColorStop(1, hexA(K.accentLine, 0));
    ctx.fillStyle = rg; ctx.fillRect(212.3, 436.2, 73.5, 1);
    ctx.save();
    ctx.translate(189, 431.6); ctx.scale(18 / 64, 18 / 64);
    ctx.globalAlpha = 0.55; ctx.strokeStyle = K.accent; ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke(path("lotusC"));
    ctx.restore();

    text(ctx, d.n, { x: SCX, top: 446.4, h: 29.76, size: 22.04, weight: 600, family: F_DEV, align: "center", color: K.digit, maxW: 220, minScale: 0.5 });
    text(ctx, d.t, { x: SCX, top: 476.8, h: 13.46, size: 10.35, align: "center", color: K.fg, maxW: 202, minScale: 0.75 });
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
    text(ctx, dstr, { x: SCX, top: 293.9 + dsize * 0.42 * (1 - roll) + (96.86 - dsize) / 2, h: dsize, size: dsize, weight: 700,
      ls: -dsize * 0.03, family: F_DISPLAY, align: "center", color: K.digit });
    ctx.globalAlpha = 1;

    /* The tap button, pressed on each count. */
    var press = 1;
    if (TAP_EFFECT && c > 0 && since < 0.24) press = since < 0.08 ? 1 - 0.04 * easeOut(since / 0.08) : 0.96 + 0.04 * easeOut((since - 0.08) / 0.16);
    this.drawTap(ctx, press);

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

    /* A finished mala: the ring bursts and the congratulations pill pops. */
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

      var label = b.dv ? d.n : d.t;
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

  /* Every character the reel will draw, per face, so the fonts can be fetched
     (Google Fonts serves each script as its own file) before the first frame. */
  Reel.textNeeds = function (cfg) {
    var S = window.REEL_DATA.strings[cfg.lang], hero = window.REEL_DATA.hero[cfg.lang], hd = cfg.header || {};
    var ui = [hero.h1, hero.sub, hero.sub.toUpperCase(), cfg.dhikr.t, hd.domain, hd.headline, hd.cta]
      .concat(cfg.bottomLines)
      .concat(Object.keys(S).map(function (k) { return S[k] || ""; }))
      .concat(Object.keys(S).map(function (k) { return (S[k] || "").toUpperCase(); }))
      .join(" ") + " 0123456789:#✓…—.,KM ";
    var digits = "0123456789:.,#KM" + (NATIVE[cfg.lang] || "");
    return { ui: ui, dev: cfg.dhikr.n + " " + hero.h1 + " " + hero.sub + " " + (hd.headline || ""), digits: digits };
  };

  Reel.W = W; Reel.H = H;
  Reel.themes = THEMES;
  window.Reel = Reel;
})();

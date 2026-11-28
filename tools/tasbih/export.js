/*
 * Turns a Reel into an MP4.
 *
 * The fast path steps through the film frame by frame and hands each frame to
 * the browser's own H.264 encoder (WebCodecs), so the file is an exact 60 fps
 * whatever the device, and usually renders faster than real time. Browsers
 * without WebCodecs fall back to recording the canvas in real time.
 */
(function () {
  "use strict";

  var FPS = 60;


  /* A yield to the event loop that a background tab does not throttle:
     setTimeout there is held to once a second, which turned a 30-second
     export into many minutes the moment the tab lost focus. */
  var chan = new MessageChannel(), queue = [];
  chan.port1.onmessage = function () { var f = queue.shift(); if (f) f(); };
  function tick() { return new Promise(function (r) { queue.push(r); chan.port2.postMessage(0); }); }

  /* Waits until the encoder has room, on its own dequeue event when it has one. */
  function drain(enc, max) {
    if (enc.encodeQueueSize <= max) return Promise.resolve();
    return new Promise(function (resolve) {
      var done = false;
      function check() {
        if (done) return;
        if (enc.encodeQueueSize <= max) { done = true; enc.removeEventListener && enc.removeEventListener("dequeue", check); resolve(); }
        else if (!("ondequeue" in enc)) tick().then(check);
      }
      if ("ondequeue" in enc) enc.addEventListener("dequeue", check);
      check();
    });
  }

  /*
   * The tap, cut from Rajan's reference reel (ReelAudio-22263.mp3, 2026-10-12):
   * its ~100 taps were found with a 2 kHz high-pass, aligned by
   * cross-correlation and averaged, so the music under them cancels and the
   * tap itself remains — a ~13 ms click centred near 2.1 kHz. 48 kHz, 16-bit,
   * peak-normalised; played at TAP_GAIN (70%, as asked).
   */
  var TAP_B64 = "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";
  var TAP_RATE = 48000, TAP_GAIN = 0.7;
  var tapBase = null;
  function clickSamples(sr) {
    if (!tapBase) {
      var bin = atob(TAP_B64), n = bin.length >> 1;
      tapBase = new Float32Array(n);
      for (var j = 0; j < n; j++) {
        var v = bin.charCodeAt(2 * j) | (bin.charCodeAt(2 * j + 1) << 8);
        tapBase[j] = (v > 32767 ? v - 65536 : v) / 32767;
      }
    }
    /* Resampled linearly when the preview's audio runs at another rate. */
    var out = new Float32Array(Math.round(tapBase.length * sr / TAP_RATE));
    for (var i = 0; i < out.length; i++) {
      var p = i * TAP_RATE / sr, k = Math.floor(p), f = p - k;
      var a = tapBase[k] || 0, b = tapBase[k + 1] || 0;
      out[i] = (a + (b - a) * f) * TAP_GAIN;
    }
    return out;
  }

  /* A soft bell for the finished tasbih: a few inharmonic partials over
     660 Hz, a 6 ms attack and a long decay, quiet under the taps. */
  var CHIME_GAIN = 0.32;
  function chimeSamples(sr) {
    var n = Math.round(2.4 * sr), out = new Float32Array(n);
    var parts = [[1, 1, 2.6], [2.01, 0.45, 3.6], [3.02, 0.18, 5], [4.23, 0.08, 7]];
    for (var i = 0; i < n; i++) {
      var t = i / sr, v = 0;
      for (var k = 0; k < parts.length; k++) v += parts[k][1] * Math.exp(-t * parts[k][2]) * Math.sin(2 * Math.PI * 660 * parts[k][0] * t);
      out[i] = v * CHIME_GAIN * Math.min(1, t / 0.006) / 1.71;
    }
    return out;
  }

  /* A recorded name for the per-count voice: folded to mono, the silence
     before and after it trimmed (so it starts on the tap), and its peak set
     to 0.9. buf is an AudioBuffer already decoded at sr. */
  var VOICE_DUCK = 0.75;
  function prepVoice(buf) {
    var n = buf.length, ch = buf.numberOfChannels, mono = new Float32Array(n), i, c;
    for (c = 0; c < ch; c++) { var d = buf.getChannelData(c); for (i = 0; i < n; i++) mono[i] += d[i] / ch; }
    var peak = 0; for (i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]));
    if (!peak) return null;
    var th = peak * 0.06, a = 0, b = n - 1, pad = Math.round(0.015 * buf.sampleRate);
    while (a < n && Math.abs(mono[a]) < th) a++;
    while (b > a && Math.abs(mono[b]) < th) b--;
    a = Math.max(0, a - pad); b = Math.min(n - 1, b + pad * 4);
    var out = mono.slice(a, b + 1), k = 0.9 / peak;
    for (i = 0; i < out.length; i++) out[i] *= k;
    return out;
  }

  /* Where the background track starts: its first 18 seconds are cut. */
  var MUSIC_SKIP = 18;

  /*
   * The film's sound, two channels at sr: the background track (from
   * MUSIC_SKIP, a short fade in, a fade out over the last 1.5 s, at
   * opts.musicVol) and a click on every count when opts.sound is on.
   * opts.music is an AudioBuffer already decoded at sr.
   */
  function soundTrack(reel, sr, opts) {
    var len = Math.ceil(reel.duration * sr);
    var L = new Float32Array(len), R = new Float32Array(len);
    var m = opts.music;
    if (m) {
      var vol = opts.musicVol == null ? 0.8 : opts.musicVol;
      /* Under a voice the music steps back, so every word is heard. */
      if (opts.voice) vol *= VOICE_DUCK;
      var a = m.getChannelData(0), b = m.numberOfChannels > 1 ? m.getChannelData(1) : a;
      var from = Math.round(MUSIC_SKIP * sr), fadeIn = Math.round(0.25 * sr), fadeOut = Math.round(1.5 * sr);
      for (var i = 0; i < len && from + i < a.length; i++) {
        var g = vol;
        if (i < fadeIn) g *= i / fadeIn;
        if (i > len - fadeOut) g *= Math.max(0, (len - i) / fadeOut);
        L[i] = a[from + i] * g; R[i] = b[from + i] * g;
      }
    }
    if (opts.chime && reel.chimeAt != null) {
      var bell = chimeSamples(sr), at0 = Math.round(reel.chimeAt * sr);
      for (var q = 0; q < bell.length && at0 + q < len; q++) { L[at0 + q] += bell[q]; R[at0 + q] += bell[q]; }
    }
    if (opts.voice) {
      /* The name, said once on every count, starting with the tap. A clip
         longer than one count is cut short with a quick fade, so voices
         never pile up. */
      var vc = opts.voice, vg = opts.voiceVol == null ? 1 : opts.voiceVol;
      var step = reel.taps.length > 1 ? reel.taps[1] - reel.taps[0] : reel.taps[0] || 1;
      var vmax = Math.min(vc.length, Math.round(step * 0.97 * sr)), vfade = Math.round(0.03 * sr);
      reel.taps.forEach(function (t) {
        var at = Math.round(t * sr);
        for (var v = 0; v < vmax && at + v < len; v++) {
          var vv = vc[v] * vg;
          if (v > vmax - vfade) vv *= (vmax - v) / vfade;
          L[at + v] += vv; R[at + v] += vv;
        }
      });
    }
    if (opts.sound) {
      /* opts.tapVol: the tap's loudness, 0–1 (TAP_GAIN when not given). */
      var click = clickSamples(sr), tg = opts.tapVol == null ? 1 : opts.tapVol / TAP_GAIN;
      reel.taps.forEach(function (t) {
        var at = Math.round(t * sr);
        for (var k = 0; k < click.length && at + k < len; k++) { L[at + k] += click[k] * tg; R[at + k] += click[k] * tg; }
      });
    }
    for (var j = 0; j < len; j++) {          /* keep the sum out of clipping */
      if (L[j] > 1) L[j] = 1; else if (L[j] < -1) L[j] = -1;
      if (R[j] > 1) R[j] = 1; else if (R[j] < -1) R[j] = -1;
    }
    return [L, R];
  }

  /* Constant quality first: each frame gets the same quantizer, so the bead
     ring and the type stay sharp through every count instead of the encoder
     starving the busy frames to hit an average. QP 16 is visually lossless
     for flat UI; Instagram re-encodes anyway, so the cleaner the source the
     better what survives. Where quantizer mode is missing, a high bitrate. */
  var QP = 16;
  /* "master": a near-lossless VP9 copy for the autopost robot, which turns it
     into H.264 with x264 (FFmpeg). Chrome's own H.264 encoder here is software
     only with no constant-quality mode and tops out near 5 Mbps, which looks
     soft on Instagram (2026-10-15). VP9_Q is VP9's quantizer, 0–63. */
  var VP9_Q = 8;
  async function pickMasterConfig(w, h) {
    var cfg = { codec: "vp09.00.51.08", width: w, height: h, framerate: FPS, bitrateMode: "quantizer", latencyMode: "quality" };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) { /* none */ }
    return null;
  }
  async function pickVideoConfig(w, h) {
    var codecs = ["avc1.640033", "avc1.64002A", "avc1.4D402A", "avc1.42E02A"];
    var tries = [];
    codecs.forEach(function (c) { tries.push({ codec: c, framerate: FPS, bitrateMode: "quantizer" }); });
    codecs.forEach(function (c) { tries.push({ codec: c, framerate: FPS, bitrate: 30e6 }); });
    ["avc1.640028", "avc1.4D4028", "avc1.42E028"].forEach(function (c) { tries.push({ codec: c, framerate: 30, bitrate: 16e6 }); });
    for (var i = 0; i < tries.length; i++) {
      var cfg = Object.assign({ width: w, height: h, avc: { format: "avc" }, latencyMode: "quality" }, tries[i]);
      try {
        var r = await VideoEncoder.isConfigSupported(cfg);
        if (r.supported) return cfg;
      } catch (e) { /* try the next */ }
    }
    return null;
  }

  async function pickAudioConfig() {
    if (typeof AudioEncoder === "undefined") return null;
    var cfg = { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };  /* Instagram Reels spec: AAC 128 kbps */
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) { /* none */ }
    return null;
  }

  async function viaWebCodecs(reel, opts, progress) {
    var canvas = reel.canvas;
    var master = !!opts.master;
    var vcfg = master ? await pickMasterConfig(canvas.width, canvas.height) : await pickVideoConfig(canvas.width, canvas.height);
    if (!vcfg) throw new Error(master ? "This browser cannot make a VP9 master." : "This browser cannot encode H.264 video.");
    var acfg = opts.sound || opts.music || opts.chime || opts.voice ? await pickAudioConfig() : null;
    var fps = vcfg.framerate;

    var muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: master ? "vp9" : "avc", width: canvas.width, height: canvas.height, frameRate: fps },
      audio: acfg ? { codec: "aac", sampleRate: acfg.sampleRate, numberOfChannels: 2 } : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset"
    });

    var failure = null;
    var enc = new VideoEncoder({
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (e) { failure = e; }
    });
    enc.configure(vcfg);

    /* The sound is encoded alongside the picture, half a second ahead of it, so
       the MP4 interleaves audio and video second by second. With all the audio
       at the end of the file, Instagram's ingest failed on every reel longer
       than ~45 s (upload phase "FILE_NOT_FOUND", 2026-10-15). */
    var aenc = null, pcm = null, aDone = 0, aTotal = 0, ABLOCK = 4800;
    if (acfg) {
      pcm = soundTrack(reel, acfg.sampleRate, opts);
      aTotal = pcm[0].length;
      aenc = new AudioEncoder({
        output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
        error: function (e) { failure = e; }
      });
      aenc.configure(acfg);
    }
    function feedAudio(untilSec) {
      if (!aenc) return;
      var until = Math.min(aTotal, Math.round(untilSec * acfg.sampleRate));
      while (aDone < until) {
        var n = Math.min(ABLOCK, aTotal - aDone), part = new Float32Array(n * 2);
        part.set(pcm[0].subarray(aDone, aDone + n), 0);
        part.set(pcm[1].subarray(aDone, aDone + n), n);
        var ad = new AudioData({ format: "f32-planar", sampleRate: acfg.sampleRate, numberOfFrames: n,
          numberOfChannels: 2, timestamp: Math.round(aDone / acfg.sampleRate * 1e6), data: part });
        aenc.encode(ad);
        ad.close();
        aDone += n;
      }
    }
    function closeAll() { try { enc.close(); } catch (e) { /* closed */ } if (aenc) try { aenc.close(); } catch (e) { /* closed */ } }

    var frames = Math.round(reel.duration * fps);
    var step = 1e6 / fps;
    for (var i = 0; i < frames; i++) {
      if (failure) { closeAll(); throw failure; }
      if (opts.signal && opts.signal.aborted) { closeAll(); throw new DOMException("Stopped", "AbortError"); }
      feedAudio((i + 1) / fps + 0.5);
      reel.draw(i / fps);
      var vf = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
      var opt = { keyFrame: i % fps === 0 };
      if (master) opt.vp9 = { quantizer: VP9_Q };
      else if (vcfg.bitrateMode === "quantizer") opt.avc = { quantizer: QP };
      enc.encode(vf, opt);
      vf.close();
      await drain(enc, 8);
      if (i % 15 === 0) { progress(i / frames); await tick(); }
    }
    feedAudio(Infinity);
    await enc.flush();
    if (aenc) await aenc.flush();
    closeAll();
    if (failure) throw failure;

    muxer.finalize();
    progress(1);
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", fps: fps, audio: !!acfg,
      mode: master ? "VP9 master" : vcfg.bitrateMode === "quantizer" ? "constant quality" : Math.round(vcfg.bitrate / 1e6) + " Mbps" };
  }

  /* Real time: the canvas is played once and recorded. Only for browsers with
     no WebCodecs; it can drop frames on a slow device, which is the problem the
     fast path exists to avoid. */
  async function viaRecorder(reel, opts, progress) {
    var types = ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    var type = types.find(function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); });
    if (!type) throw new Error("This browser cannot record video. Use Chrome or Edge.");
    var stream = reel.canvas.captureStream(FPS);
    var rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
    var parts = [];
    rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
    var done = new Promise(function (r) { rec.onstop = r; });
    rec.start(250);
    var t0 = performance.now();
    await new Promise(function (resolve, reject) {
      (function frame() {
        if (opts.signal && opts.signal.aborted) { rec.stop(); reject(new DOMException("Stopped", "AbortError")); return; }
        var t = (performance.now() - t0) / 1000;
        reel.draw(Math.min(t, reel.duration));
        progress(Math.min(1, t / reel.duration));
        if (t >= reel.duration + 0.1) resolve(); else requestAnimationFrame(frame);
      })();
    });
    rec.stop();
    await done;
    stream.getTracks().forEach(function (tr) { tr.stop(); });
    var ext = type.indexOf("mp4") >= 0 ? "mp4" : "webm";
    return { blob: new Blob(parts, { type: type.split(";")[0] }), ext: ext, fps: FPS, audio: false, realtime: true };
  }

  window.ReelExport = {
    supported: typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined",
    run: function (reel, opts, progress) {
      return this.supported ? viaWebCodecs(reel, opts, progress) : viaRecorder(reel, opts, progress);
    },
    clickSamples: clickSamples,
    TAP_GAIN: TAP_GAIN,
    chimeSamples: chimeSamples,
    prepVoice: prepVoice,
    MUSIC_SKIP: MUSIC_SKIP,
    VOICE_DUCK: VOICE_DUCK,
    SAMPLE_RATE: 48000
  };
})();

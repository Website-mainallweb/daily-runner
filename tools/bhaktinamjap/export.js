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

  /* A short wooden "tock" for each count. */
  function clickSamples(sr) {
    var n = Math.round(sr * 0.05), a = new Float32Array(n), seed = 1;
    for (var i = 0; i < n; i++) {
      var t = i / sr;
      seed = (seed * 16807) % 2147483647;
      var noise = (seed / 2147483647) * 2 - 1;
      var tone = Math.sin(2 * Math.PI * 1650 * t) * 0.45 + Math.sin(2 * Math.PI * 820 * t) * 0.35;
      a[i] = (tone * Math.exp(-t * 85) + noise * Math.exp(-t * 420) * 0.5) * 0.6;
    }
    return a;
  }

  /*
   * Counts with a naam recording: one count every `step` seconds (the speed
   * set for that recording), the first count on the first naam (marks[0], the
   * second in the file where the first naam is sung) at T1. The file plays
   * from (marks[0] - T1); when it ends it starts again from the top, for as
   * long as the film runs. Returns { T1, start, step, taps }.
   */
  function naamPlan(marks, count, step) {
    var m0 = marks && marks.length ? marks[0] : 0, T1 = Math.min(m0, 1), taps = [];
    for (var i = 0; i < count; i++) taps.push(T1 + i * step);
    return { T1: T1, start: m0 - T1, step: step, taps: taps };
  }

  /*
   * The film's sound, two channels at sr.
   * opts.naam: { buf: AudioBuffer at sr, marks, step, vol } — the recording,
   * started per naamPlan and repeated whole when it ends (a short fade at each
   * join). A fade out over the last 1.5 s.
   * opts.sound: the wooden tock on every count.
   */
  var LOOP_FADE = 0.03;
  function soundTrack(reel, sr, opts) {
    var len = Math.ceil(reel.duration * sr);
    var L = new Float32Array(len), R = new Float32Array(len), i;
    var nm = opts.naam;
    if (nm && nm.buf && nm.step) {
      var a = nm.buf.getChannelData(0), b = nm.buf.numberOfChannels > 1 ? nm.buf.getChannelData(1) : a;
      var plan = naamPlan(nm.marks, reel.taps.length, nm.step);
      var N = a.length, S0 = Math.round(plan.start * sr), xf = Math.round(LOOP_FADE * sr);
      var vol = nm.vol == null ? 1 : nm.vol, fadeOut = Math.round(1.5 * sr);
      for (i = 0; i < len; i++) {
        var abs = S0 + i, p = abs % N, g = vol;
        /* at each repeat: the end fades out and the top fades back in */
        if (abs >= N && p < xf) g *= p / xf;
        if (N - p < xf && i + (N - p) < len) g *= (N - p) / xf;
        if (i > len - fadeOut) g *= Math.max(0, (len - i) / fadeOut);
        L[i] = a[p] * g; R[i] = b[p] * g;
      }
    }
    if (opts.sound) {
      var click = clickSamples(sr);
      reel.taps.forEach(function (t) {
        var at = Math.round(t * sr);
        for (var c = 0; c < click.length && at + c < len; c++) { L[at + c] += click[c]; R[at + c] += click[c]; }
      });
    }
    for (i = 0; i < len; i++) {          /* keep the sum out of clipping */
      if (L[i] > 1) L[i] = 1; else if (L[i] < -1) L[i] = -1;
      if (R[i] > 1) R[i] = 1; else if (R[i] < -1) R[i] = -1;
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
    var acfg = opts.sound || opts.naam ? await pickAudioConfig() : null;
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
    naamPlan: naamPlan,
    SAMPLE_RATE: 48000
  };
})();

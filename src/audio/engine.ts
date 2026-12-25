import type { Track } from "../types";

export type EngineSnapshot = {
  ready: boolean;
  playing: boolean;
  time: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  sampleRate: number;
  channels: number;
  trackId: string | null;
  crossfading: boolean;
  stalled: boolean;
};

type Slot = {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
};

const BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/**
 * ChaosBit audio engine.
 * Two <audio> slots share a Web Audio graph (graph → preamp → 10× peaking EQ →
 * master → analyser → out). The idle slot is used to preload the next track so
 * playback can be gapless or truly crossfaded (0–12s).
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private slots: Slot[] = [];
  private bands: BiquadFilterNode[] = [];
  private preamp: GainNode | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private spectrum = new Uint8Array(0);
  private active = 0;
  private current: Track | null = null;
  private armed: Track | null = null;
  private fading = false;
  private fadeTimer = 0;
  private sleepFading = false;
  private sleepFadeTimer = 0;
  private raf = 0;
  private lastEmit = 0;
  private lastSilenceCheck = 0;
  private silenceSince: number | null = null;
  private listeners = new Set<() => void>();
  private cfg = { volume: 0.8, muted: false, speed: 1, crossfade: 0, gapless: true, skipSilence: false };
  private eqEnabled = false;
  private eqGains: number[] = new Array(10).fill(0);
  private ytPlayer: any = null;
  private ytReady: Promise<void> | null = null;
  private ytVideoId: string | null = null;
  private ytMode = false;
  private directEl: HTMLAudioElement | null = null;
  private directMode = false;
  private ytContainer: HTMLDivElement | null = null;
  private stereoPanner: StereoPannerNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private normalizeEnabled = false;
  private normGain = 1;
  private normTimer = 0;
  private normSamples = 0;
  private normSumSq = 0;
  private loudnessMap: Record<string, number> = (() => {
    try {
      const raw = localStorage.getItem("chaosbit:loudness:v1");
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  })();
  private stereoWidth = 0;
  private bitExact = false;
  private outputSinkId = "";

  private snap: EngineSnapshot = {
    ready: false,
    playing: false,
    time: 0,
    duration: 0,
    buffered: 0,
    volume: 0.8,
    muted: false,
    sampleRate: 0,
    channels: 2,
    trackId: null,
    crossfading: false,
    stalled: false,
  };

  onAdvance: ((reason: "crossfade" | "gapless") => void) | null = null;
  onEnded: (() => void) | null = null;
  onError: ((message: string) => void) | null = null;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  getSnapshot = (): EngineSnapshot => this.snap;
  isDirectMode = (): boolean => this.directMode;
  isContextSuspended = (): boolean => this.ctx?.state === "suspended";

  private emit(force = false) {
    const el = this.slots[this.active]?.el;
    const now = performance.now();
    if (!force && now - this.lastEmit < 90) return;
    this.lastEmit = now;
    if (this.directMode) {
      const del = this.directEl;
      const buffered = del && del.buffered.length ? del.buffered.end(del.buffered.length - 1) : 0;
      this.snap = {
        ...this.snap,
        ready: true,
        playing: !!del && !del.paused,
        time: del?.currentTime ?? 0,
        duration: del && isFinite(del.duration) ? del.duration : (this.current?.duration ?? 0),
        buffered,
        sampleRate: this.ctx?.sampleRate ?? 0,
        channels: this.analyser?.channelCount ?? 2,
        trackId: this.current?.id ?? null,
        crossfading: false,
      };
      this.listeners.forEach((l) => l());
      return;
    }
    if (this.ytMode) {
      const p = this.ytPlayer;
      let state = -1;
      let t = 0;
      let d = 0;
      try { state = p?.getPlayerState?.() ?? -1; t = p?.getCurrentTime?.() ?? 0; d = p?.getDuration?.() ?? 0; } catch { /* ignore */ }
      this.snap = {
        ...this.snap,
        ready: true,
        playing: state === 1,
        time: t,
        duration: d || (this.current?.duration ?? 0),
        buffered: 0,
        sampleRate: this.ctx?.sampleRate ?? 0,
        channels: this.analyser?.channelCount ?? 2,
        trackId: this.current?.id ?? null,
        crossfading: false,
        stalled: state === 3,
      };
      this.listeners.forEach((l) => l());
      return;
    }
    const buffered = el && el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0;
    this.snap = {
      ...this.snap,
      ready: !!this.ctx,
      playing: !!el && !el.paused,
      time: el?.currentTime ?? 0,
      duration: el && isFinite(el.duration) ? el.duration : (this.current?.duration ?? 0),
      buffered,
      sampleRate: this.ctx?.sampleRate ?? 0,
      channels: this.analyser?.channelCount ?? 2,
      trackId: this.current?.id ?? null,
      crossfading: this.fading,
    };
    this.listeners.forEach((l) => l());
  }

  private ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;

    this.preamp = ctx.createGain();
    this.preamp.gain.value = 1;
    this.bands = BAND_FREQUENCIES.map((freq) => {
      const b = ctx.createBiquadFilter();
      b.type = "peaking";
      b.frequency.value = freq;
      b.Q.value = 1.05;
      b.gain.value = 0;
      return b;
    });
    this.master = ctx.createGain();
    this.master.gain.value = this.cfg.muted ? 0 : this.cfg.volume;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.78;
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);

    if (this.eqEnabled) {
      this.bands.forEach((b, i) => (b.gain.value = this.eqGains[i] ?? 0));
    }

    this.stereoPanner = ctx.createStereoPanner();
    this.stereoPanner.pan.value = this.stereoWidth;
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -24;
    this.compressor.knee.value = 30;
    this.compressor.ratio.value = this.normalizeEnabled ? 12 : 1;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.25;
    this.preamp.connect(this.bands[0]);
    for (let i = 0; i < this.bands.length - 1; i++) this.bands[i].connect(this.bands[i + 1]);
    this.bands[this.bands.length - 1].connect(this.master);
    this.master.connect(this.compressor);
    this.compressor.connect(this.stereoPanner);
    this.stereoPanner.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    for (let i = 0; i < 2; i++) {
      const el = new Audio();
      el.crossOrigin = "anonymous";
      el.preload = "auto";
      el.setAttribute("playsinline", "true");
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = 1;
      source.connect(gain);
      gain.connect(this.preamp);
      const slot: Slot = { el, source, gain };
      this.slots.push(slot);
      el.addEventListener("ended", () => this.handleEnded(i));
      el.addEventListener("waiting", () => {
        if (i === this.active) {
          this.snap = { ...this.snap, stalled: true };
          this.emit(true);
        }
      });
      el.addEventListener("playing", () => {
        if (i === this.active) {
          this.snap = { ...this.snap, stalled: false };
          this.emit(true);
        }
      });
      el.addEventListener("error", () => {
        if (i !== this.active || !el.dataset.trackId) return;
        const cur = this.current;
        if (cur && /^https?:/i.test(cur.src) && !cur.local) {
          // The host may refuse both CORS and the graph: remember that and play
          // the same URL straight from the element instead of failing.
          try { corsCache.set(new URL(cur.src).host, { ok: false, at: Date.now() }); } catch { /* ignore */ }
          void this.playDirect(cur, true);
          return;
        }
        const e = el.error;
        this.onError?.(e ? (e.message || `Audio could not load (code ${e.code})`) : "Audio could not load");
      });
    }
    return ctx;
  }

  private startClock() {
    if (this.raf) return;
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.tick();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stopClock() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick() {
    if (this.directMode) {
      this.emit();
      return;
    }
    if (this.ytMode) {
      const p = this.ytPlayer;
      if (p) {
        try {
          const t = p.getCurrentTime?.() ?? 0;
          const d = p.getDuration?.() ?? 0;
          const state = p.getPlayerState?.() ?? -1;
          this.snap = {
            ...this.snap,
            ready: true,
            playing: state === 1,
            time: t,
            duration: d || (this.current?.duration ?? 0),
            buffered: 0,
            trackId: this.current?.id ?? null,
            crossfading: false,
            stalled: state === 3,
          };
        } catch { /* ignore */ }
      }
      this.emit();
      return;
    }
    const slot = this.slots[this.active];
    if (!slot) return;
    const el = slot.el;
    this.emit();
    if (!el.paused) {
      if (!this.fading && this.cfg.crossfade > 0 && this.armed && isFinite(el.duration) && el.duration > 0) {
        const remaining = el.duration - el.currentTime;
        if (remaining <= this.cfg.crossfade && remaining > 0.08) this.beginCrossfade();
      }
      if (this.cfg.skipSilence) this.checkSilence();
    }
  }

  /** Total slots in the graph (one playing, one preloading for gapless/crossfade). */
  get slotCount(): number {
    return this.slots.length;
  }

  private ensureYtPlayer(): Promise<any> {
    if (this.ytPlayer) return Promise.resolve(this.ytPlayer);
    if (this.ytReady) return this.ytReady.then(() => this.ytPlayer);
    this.ytReady = new Promise<void>((resolve) => {
      if (!this.ytContainer) {
        const div = document.createElement("div");
        div.style.position = "fixed";
        div.style.width = "1px";
        div.style.height = "1px";
        div.style.opacity = "0";
        div.style.pointerEvents = "none";
        div.style.left = "-9999px";
        document.body.appendChild(div);
        this.ytContainer = div;
      }
      const init = () => {
        try {
          this.ytPlayer = new (window as any).YT.Player(this.ytContainer, {
            width: 1,
            height: 1,
            playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1, playsinline: 1 },
            events: {
              onReady: () => {
                try {
                  const iframe = this.ytPlayer?.getIframe?.();
                  if (iframe) iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
                } catch { /* ignore */ }
                resolve();
              },
              onStateChange: (e: { data: number }) => {
                if (e.data === 0) {
                  this.stopClock();
                  this.emit(true);
                  this.onEnded?.();
                }
              },
            },
          });
        } catch {
          resolve();
        }
      };
      if ((window as any).YT?.Player) init();
      else {
        const prev = (window as any).onYouTubeIframeAPIReady;
        (window as any).onYouTubeIframeAPIReady = () => {
          prev?.();
          init();
        };
        const s = document.createElement("script");
        s.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(s);
      }
    });
    return this.ytReady.then(() => this.ytPlayer);
  }

  private ensureDirect() {
    if (this.directEl) return this.directEl;
    const el = new Audio();
    el.preload = "auto";
    el.setAttribute("playsinline", "true");
    // no crossOrigin: plain playback, works even without CORS headers
    this.directEl = el;
    el.addEventListener("ended", () => {
      if (this.directMode) {
        this.stopClock();
        this.emit(true);
        this.onEnded?.();
      }
    });
    el.addEventListener("waiting", () => {
      if (this.directMode) {
        this.snap = { ...this.snap, stalled: true };
        this.emit(true);
      }
    });
    el.addEventListener("playing", () => {
      if (this.directMode) {
        this.snap = { ...this.snap, stalled: false };
        this.emit(true);
      }
    });
    el.addEventListener("error", () => {
      if (this.directMode && this.directEl?.dataset.trackId) {
        const e = this.directEl.error;
        this.onError?.(e ? (e.message || `Audio could not load (code ${e.code})`) : "Audio could not load");
      }
    });
    el.addEventListener("loadedmetadata", () => {
      if (this.directMode) this.emit(true);
    });
    return el;
  }

  /** Create the hidden YouTube player early so the first YouTube play starts faster. */
  warmYouTube() {
    void this.ensureYtPlayer().catch(() => undefined);
  }

  prime() {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === "suspended") void ctx.resume();
    } catch { /* ignore */ }
    try {
      const el = this.ensureDirect();
      void el.play().then(() => { try { el.pause(); } catch { /* ignore */ } }).catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }

  async play(track: Track, autoplay = true) {
    // The full YouTube stream wins over a catalogue preview URL left on the track.
    if (track.streamUrl && track.streamUrl !== track.src) track = { ...track, src: track.streamUrl };
    // CORS probe: if the host does not allow CORS, use direct (non-graph) playback.
    const isRemote = /^https?:/i.test(track.src) && !track.local;
    if (isRemote) {
      const ok = await corsAllowed(track.src);
      if (!ok) {
        return this.playDirect(track, autoplay);
      }
    }
    const ytId = track.youtubeId;
    if (ytId) {
      this.ytMode = true;
      this.directMode = false;
      this.slots.forEach((s) => s.el.pause());
      try { this.directEl?.pause(); } catch { /* ignore */ }
      this.current = track;
      this.ytVideoId = ytId;
      this.silenceSince = null;
      if (this.normalizeEnabled) {
        const rms = this.loadLoudness(track.id);
        this.normGain = rms ? this.clampNormGain(this.NORM_TARGET_RMS / rms) : 1;
      } else {
        this.normGain = 1;
      }
      try {
        const player = await this.ensureYtPlayer();
        player.loadVideoById(ytId);
        if (autoplay) player.playVideo?.();
        if (this.cfg.volume !== undefined) player.setVolume?.(Math.round((this.cfg.muted ? 0 : this.cfg.volume * this.normGain) * 100));
      } catch {
        this.onError?.("Could not load this track. Skipping…");
      }
      this.startClock();
      this.emit(true);
      return;
    }
    this.ytMode = false;
    this.directMode = false;
    try { this.ytPlayer?.pauseVideo?.(); } catch { /* ignore */ }
    try { this.directEl?.pause(); } catch { /* ignore */ }
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch (e) { this.onError?.(e instanceof Error ? e.message : "AudioContext could not resume"); }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.onError?.("AudioContext is suspended — tap play to resume");
    }
    const slot = this.slots[this.active];
    const changed = slot.el.dataset.trackId !== track.id;
    if (changed) {
      const other = this.slots[1 - this.active];
      other.el.pause();
      other.gain.gain.cancelScheduledValues(ctx.currentTime);
      other.gain.gain.setValueAtTime(1, ctx.currentTime);
      slot.el.src = track.src;
      slot.el.dataset.trackId = track.id;
      slot.el.playbackRate = this.cfg.speed;
      slot.gain.gain.cancelScheduledValues(ctx.currentTime);
      slot.gain.gain.setValueAtTime(1, ctx.currentTime);
      this.armed = null;
      this.fading = false;
    }
    this.current = track;
    this.silenceSince = null;
    this.applyVolume();
    if (this.normalizeEnabled) this.startNormMeasurement(track.id);
    else { this.normGain = 1; this.applyNormGain(true); }
    if (autoplay) {
      try {
        await slot.el.play();
      } catch {
        this.onError?.("Playback was blocked. Press play to start.");
      }
    }
    this.startClock();
    this.emit(true);
  }

  async playDirect(track: Track, autoplay = true) {
    this.ytMode = false;
    try { this.ytPlayer?.pauseVideo?.(); } catch { /* ignore */ }
    this.slots.forEach((s) => { try { s.el.pause(); } catch { /* ignore */ } });
    const ctx = this.ctx; // may be null; direct playback does not require graph
    if (ctx && ctx.state === "suspended") { try { await ctx.resume(); } catch (e) { this.onError?.(e instanceof Error ? e.message : "AudioContext could not resume"); } }
    if (ctx && ctx.state === "suspended") this.onError?.("AudioContext is suspended — tap play to resume");
    const el = this.ensureDirect();
    const changed = el.dataset.trackId !== track.id;
    if (changed) {
      el.pause();
      el.src = track.src;
      el.dataset.trackId = track.id;
      el.playbackRate = this.cfg.speed;
    }
    this.current = track;
    this.directMode = true;
    this.active = 0; // keep active index sane
    if (this.normalizeEnabled) {
      const rms = this.loadLoudness(track.id);
      this.normGain = rms ? this.clampNormGain(this.NORM_TARGET_RMS / rms) : 1;
    } else {
      this.normGain = 1;
    }
    this.applyNormGain(true);
    if (autoplay) {
      try {
        el.volume = this.cfg.muted ? 0 : Math.max(0, Math.min(1, this.cfg.volume * this.normGain));
        await el.play();
      } catch {
        this.onError?.("Playback was blocked. Press play to start.");
      }
    }
    this.startClock();
    this.emit(true);
  }

  fadeOut(seconds = 10) {
    // seconds may be fractional; guard minimum handled by caller, but clamp here.
    const dur = Math.max(0.05, seconds);
    // cancel any prior sleep fade
    if (this.sleepFadeTimer) { window.clearInterval(this.sleepFadeTimer); this.sleepFadeTimer = 0; }
    this.sleepFading = true;
    const targetVol = this.cfg.muted ? 0 : Math.max(0, this.cfg.volume);
    if (this.ytMode) {
      const start = targetVol * 100;
      const steps = Math.max(1, Math.round(dur * 20));
      let i = 0;
      this.sleepFadeTimer = window.setInterval(() => {
        i += 1;
        try { this.ytPlayer?.setVolume?.(Math.max(0, Math.round(start * (1 - i / steps)))); } catch { /* ignore */ }
        if (i >= steps) { window.clearInterval(this.sleepFadeTimer); this.sleepFadeTimer = 0; }
      }, (dur * 1000) / steps);
      return;
    }
    if (this.directMode && this.directEl) {
      const el = this.directEl;
      const start = el.volume;
      const steps = Math.max(1, Math.round(dur * 20));
      let i = 0;
      this.sleepFadeTimer = window.setInterval(() => {
        i += 1;
        try { el.volume = Math.max(0, start * (1 - i / steps)); } catch { /* ignore */ }
        if (i >= steps) { window.clearInterval(this.sleepFadeTimer); this.sleepFadeTimer = 0; }
      }, (dur * 1000) / steps);
      return;
    }
    if (this.ctx && this.master) {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(0.0001, t + dur);
    }
  }

  cancelFade() {
    if (!this.sleepFading) return;
    this.sleepFading = false;
    if (this.sleepFadeTimer) { window.clearInterval(this.sleepFadeTimer); this.sleepFadeTimer = 0; }
    const target = this.cfg.muted ? 0 : Math.max(0.0001, this.cfg.volume ** 1.8);
    // ramp up over ~1s
    if (this.ytMode) {
      const end = this.cfg.muted ? 0 : Math.round(this.cfg.volume * 100);
      const steps = 20;
      let i = 0;
      const id = window.setInterval(() => {
        i += 1;
        try { this.ytPlayer?.setVolume?.(Math.round(end * (i / steps))); } catch { /* ignore */ }
        if (i >= steps) window.clearInterval(id);
      }, 50);
      return;
    }
    if (this.directMode && this.directEl) {
      const el = this.directEl;
      const start = el.volume;
      const end = this.cfg.muted ? 0 : Math.max(0, this.cfg.volume);
      const steps = 20;
      let i = 0;
      const id = window.setInterval(() => {
        i += 1;
        try { el.volume = start + (end - start) * (i / steps); } catch { /* ignore */ }
        if (i >= steps) window.clearInterval(id);
      }, 50);
      return;
    }
    if (this.ctx && this.master) {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(target, t + 1);
    }
  }

  restoreVolume() {
    this.sleepFading = false;
    if (this.sleepFadeTimer) { window.clearInterval(this.sleepFadeTimer); this.sleepFadeTimer = 0; }
    if (this.ytMode) {
      try { this.ytPlayer?.setVolume?.(Math.round((this.cfg.muted ? 0 : this.cfg.volume) * 100)); } catch { /* ignore */ }
      return;
    }
    if (this.directMode && this.directEl) {
      this.directEl.volume = this.cfg.muted ? 0 : Math.max(0, this.cfg.volume);
      return;
    }
    if (this.ctx && this.master) {
      const ctx = this.ctx;
      const target = this.cfg.muted ? 0.0001 : Math.max(0.0001, this.cfg.volume ** 1.8);
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setValueAtTime(target, ctx.currentTime);
    }
  }

  resumeContext() {
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  setNormalize(on: boolean) {
    this.normalizeEnabled = on;
    if (this.compressor) {
      this.compressor.ratio.value = on ? 12 : 1;
      this.compressor.threshold.value = on ? -24 : 0;
    }
    if (!on) {
      this.normGain = 1;
      this.stopNormMeasurement();
      this.applyNormGain(true);
    } else {
      this.applyNormGain(true);
      if (this.current && !this.directMode && !this.ytMode) this.startNormMeasurement(this.current.id);
    }
  }

  // Target RMS for per-track loudness normalization (≈ -20 dBFS).
  private readonly NORM_TARGET_RMS = 0.1;

  private clampNormGain(g: number): number {
    if (!isFinite(g) || g <= 0) return 1;
    return Math.min(2.0, Math.max(0.25, g));
  }

  private loadLoudness(id: string): number | null {
    const v = this.loudnessMap[id];
    return typeof v === "number" && isFinite(v) && v > 0 ? v : null;
  }

  private saveLoudness(id: string, rms: number) {
    this.loudnessMap[id] = rms;
    try { localStorage.setItem("chaosbit:loudness:v1", JSON.stringify(this.loudnessMap)); } catch { /* ignore */ }
  }

  private applyNormGain(immediate: boolean) {
    const g = this.normalizeEnabled ? this.normGain : 1;
    if (this.ytMode) {
      try { this.ytPlayer?.setVolume?.(Math.round((this.cfg.muted ? 0 : this.cfg.volume * g) * 100)); } catch { /* ignore */ }
      return;
    }
    if (this.directMode) {
      if (this.directEl) this.directEl.volume = this.cfg.muted ? 0 : Math.max(0, Math.min(1, this.cfg.volume * g));
      return;
    }
    if (!this.ctx || !this.preamp) return;
    const t = this.ctx.currentTime;
    this.preamp.gain.cancelScheduledValues(t);
    if (immediate) {
      this.preamp.gain.setValueAtTime(g, t);
    } else {
      this.preamp.gain.setValueAtTime(this.preamp.gain.value, t);
      this.preamp.gain.linearRampToValueAtTime(g, t + 0.5);
    }
  }

  private stopNormMeasurement() {
    if (this.normTimer) { window.clearInterval(this.normTimer); this.normTimer = 0; }
  }

  private startNormMeasurement(trackId: string) {
    this.stopNormMeasurement();
    this.normSamples = 0;
    this.normSumSq = 0;
    const rms = this.loadLoudness(trackId);
    if (rms) {
      this.normGain = this.clampNormGain(this.NORM_TARGET_RMS / rms);
    } else {
      this.normGain = 1;
    }
    this.applyNormGain(true);
    if (!this.normalizeEnabled) return;
    this.normTimer = window.setInterval(() => {
      if (!this.normalizeEnabled || this.directMode || this.ytMode || !this.analyser || !this.ctx) return;
      const slot = this.slots[this.active];
      if (!slot || slot.el.paused) return;
      const buf = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const sampleRms = Math.sqrt(sum / buf.length);
      if (isFinite(sampleRms) && sampleRms > 0) {
        this.normSumSq += sampleRms * sampleRms;
        this.normSamples += 1;
      }
      if (this.normSamples >= 10 && (this.normSamples === 10 || this.normSamples % 5 === 0)) {
        const overallRms = Math.sqrt(this.normSumSq / this.normSamples);
        if (overallRms > 0) {
          if (this.current?.id) this.saveLoudness(this.current.id, overallRms);
          const newGain = this.clampNormGain(this.NORM_TARGET_RMS / overallRms);
          if (Math.abs(newGain - this.normGain) > 0.02) {
            this.normGain = newGain;
            this.applyNormGain(false);
          }
        }
      }
    }, 1000);
  }

  playCurrent() {
    if (this.directMode) {
      if (this.directEl) { void this.ctx?.resume(); void this.directEl.play().catch(() => undefined); }
      this.startClock();
      this.emit(true);
      return;
    }
    if (this.ytMode) {
      void this.ensureYtPlayer().then((p) => { try { p?.playVideo?.(); } catch { /* ignore */ } });
      this.startClock();
      this.emit(true);
      return;
    }
    const slot = this.slots[this.active];
    if (!slot || !this.ctx) return;
    void this.ctx.resume();
    void slot.el.play().catch(() => undefined);
    this.startClock();
    this.emit(true);
  }

  pause() {
    if (this.sleepFading) this.restoreVolume();
    if (this.directMode) {
      if (this.directEl) this.directEl.pause();
      this.stopClock();
      this.emit(true);
      return;
    }
    if (this.ytMode) {
      try { this.ytPlayer?.pauseVideo?.(); } catch { /* ignore */ }
      this.stopClock();
      this.emit(true);
      return;
    }
    if (this.fadeTimer) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = 0;
    }
    if (this.fading && this.ctx) {
      this.fading = false;
      this.slots.forEach((s) => {
        s.gain.gain.cancelScheduledValues(this.ctx!.currentTime);
        s.gain.gain.setValueAtTime(1, this.ctx!.currentTime);
      });
    }
    this.slots.forEach((s) => s.el.pause());
    this.stopClock();
    this.emit(true);
  }

  restart() {
    if (this.ytMode) {
      try { this.ytPlayer?.seekTo?.(0, true); this.ytPlayer?.playVideo?.(); } catch { /* ignore */ }
      this.startClock();
      this.emit(true);
      return;
    }
    const slot = this.slots[this.active];
    if (!slot) return;
    slot.el.currentTime = 0;
    this.playCurrent();
  }

  seek(seconds: number) {
    if (this.directMode) {
      const el = this.directEl;
      if (el && isFinite(el.duration)) el.currentTime = Math.min(Math.max(0, seconds), Math.max(0, el.duration - 0.05));
      this.emit(true);
      return;
    }
    if (this.ytMode) {
      try { this.ytPlayer?.seekTo?.(seconds, true); } catch { /* ignore */ }
      this.emit(true);
      return;
    }
    const el = this.slots[this.active]?.el;
    if (!el || !isFinite(el.duration)) return;
    el.currentTime = Math.min(Math.max(0, seconds), Math.max(0, el.duration - 0.05));
    this.emit(true);
  }

  nudge(delta: number) {
    const el = this.slots[this.active]?.el;
    if (!el) return;
    this.seek(el.currentTime + delta);
  }

  setVolume(volume: number) {
    this.cfg.volume = Math.min(1, Math.max(0, volume));
    if (this.ytMode) {
      try { this.ytPlayer?.setVolume?.(Math.round((this.cfg.muted ? 0 : this.cfg.volume * this.normGain) * 100)); } catch { /* ignore */ }
    } else if (this.directMode) {
      if (this.directEl) this.directEl.volume = this.cfg.muted ? 0 : Math.max(0, Math.min(1, this.cfg.volume * this.normGain));
    } else {
      this.applyVolume();
      if (this.normalizeEnabled) this.applyNormGain(true);
    }
    this.emit(true);
  }

  setMuted(muted: boolean) {
    this.cfg.muted = muted;
    if (this.ytMode) {
      try { this.ytPlayer?.setVolume?.(Math.round((muted ? 0 : this.cfg.volume * this.normGain) * 100)); } catch { /* ignore */ }
    } else if (this.directMode) {
      if (this.directEl) this.directEl.volume = muted ? 0 : Math.max(0, Math.min(1, this.cfg.volume * this.normGain));
    } else {
      this.applyVolume();
      if (this.normalizeEnabled) this.applyNormGain(true);
    }
    this.emit(true);
  }

  private applyVolume() {
    if (!this.master || !this.ctx) return;
    const target = this.cfg.muted ? 0.0001 : Math.max(0.0001, this.cfg.volume ** 1.8);
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  setSpeed(rate: number) {
    this.cfg.speed = rate;
    this.slots.forEach((s) => (s.el.playbackRate = rate));
    if (this.ytMode) {
      try { this.ytPlayer?.setPlaybackRate?.(rate); } catch { /* ignore */ }
    }
  }

  setCrossfade(seconds: number) {
    this.cfg.crossfade = seconds;
  }

  setGapless(on: boolean) {
    this.cfg.gapless = on;
  }

  setSkipSilence(on: boolean) {
    this.cfg.skipSilence = on;
    this.silenceSince = null;
  }

  setEq(gains: number[], enabled: boolean) {
    this.eqGains = gains;
    this.eqEnabled = enabled;
    if (!this.ctx) return;
    this.bands.forEach((b, i) => {
      const target = enabled ? gains[i] ?? 0 : 0;
      b.gain.setTargetAtTime(target, this.ctx!.currentTime, 0.05);
    });
  }

  setStereoWidth(value: number) {
    this.stereoWidth = Math.max(-1, Math.min(1, value));
    if (this.stereoPanner) this.stereoPanner.pan.setTargetAtTime(this.stereoWidth, this.ctx?.currentTime ?? 0, 0.05);
  }

  getStereoWidth(): number {
    return this.stereoWidth;
  }

  setBitExact(on: boolean) {
    this.bitExact = on;
    if (!this.ctx || !this.preamp || !this.master || !this.analyser || !this.stereoPanner) return;
    // Disconnect existing chain
    try { this.preamp.disconnect(); } catch { /* ignore */ }
    this.bands.forEach((b) => { try { b.disconnect(); } catch { /* ignore */ } });
    try { this.master.disconnect(); } catch { /* ignore */ }
    try { this.stereoPanner.disconnect(); } catch { /* ignore */ }
    if (on) {
      // Bypass EQ + panner: preamp -> master -> analyser
      this.preamp.connect(this.master);
      this.master.connect(this.analyser);
    } else {
      this.preamp.connect(this.bands[0]);
      for (let i = 0; i < this.bands.length - 1; i++) this.bands[i].connect(this.bands[i + 1]);
      this.bands[this.bands.length - 1].connect(this.master);
      this.master.connect(this.stereoPanner);
      this.stereoPanner.connect(this.analyser);
      this.bands.forEach((b, i) => {
        const target = this.eqEnabled ? this.eqGains[i] ?? 0 : 0;
        b.gain.setTargetAtTime(target, this.ctx!.currentTime, 0.05);
      });
    }
  }

  getBitExact(): boolean {
    return this.bitExact;
  }

  async setOutputSink(deviceId: string): Promise<boolean> {
    this.outputSinkId = deviceId;
    const ctx = this.ctx;
    if (!ctx) return false;
    const anyCtx = ctx as unknown as { setSinkId?: (id: string) => Promise<void> };
    if (typeof anyCtx.setSinkId === "function") {
      try {
        await anyCtx.setSinkId(deviceId);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  async listOutputDevices(): Promise<MediaDeviceInfo[]> {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return [];
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === "audiooutput");
    } catch {
      return [];
    }
  }

  getOutputSinkId(): string {
    return this.outputSinkId;
  }

  /** Preload the upcoming track into the idle slot. */
  armNext(track: Track | null) {
    this.armed = track;
    if (!track || this.fading || !this.ctx) return;
    const idle = this.slots[1 - this.active];
    if (this.slots[this.active].el.dataset.trackId === track.id) return;
    if (idle.el.dataset.trackId !== track.id) {
      idle.el.src = track.src;
      idle.el.dataset.trackId = track.id;
      idle.el.playbackRate = this.cfg.speed;
      try {
        idle.el.load();
      } catch {
        /* ignore */
      }
    }
  }

  private beginCrossfade() {
    if (!this.ctx || !this.armed) return;
    const ctx = this.ctx;
    const outIdx = this.active;
    const inIdx = 1 - outIdx;
    const out = this.slots[outIdx];
    const inc = this.slots[inIdx];
    const upcoming = this.armed;
    const remaining = Math.max(0.4, (out.el.duration || 0) - out.el.currentTime);
    const dur = Math.max(0.4, Math.min(this.cfg.crossfade, remaining));
    if (inc.el.dataset.trackId !== upcoming.id) {
      inc.el.src = upcoming.src;
      inc.el.dataset.trackId = upcoming.id;
    }
    try {
      inc.el.currentTime = 0;
    } catch {
      /* ignore */
    }
    inc.el.playbackRate = this.cfg.speed;
    const t = ctx.currentTime;
    inc.gain.gain.cancelScheduledValues(t);
    inc.gain.gain.setValueAtTime(0.0001, t);
    inc.gain.gain.exponentialRampToValueAtTime(1, t + dur);
    out.gain.gain.cancelScheduledValues(t);
    out.gain.gain.setValueAtTime(Math.max(0.0001, Math.min(1, out.gain.gain.value || 1)), t);
    out.gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    void inc.el.play().catch(() => undefined);

    this.fading = true;
    this.emit(true);
    this.fadeTimer = window.setTimeout(() => {
      if (!this.ctx) return;
      out.el.pause();
      out.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      out.gain.gain.setValueAtTime(1, this.ctx.currentTime);
      this.active = inIdx;
      this.current = upcoming;
      this.armed = null;
      this.fading = false;
      this.emit(true);
      this.onAdvance?.("crossfade");
    }, dur * 1000);
  }

  private handleEnded(idx: number) {
    this.stopNormMeasurement();
    if (!this.ctx) return;
    if (idx !== this.active) return;
    if (this.fading) return;
    const idleIdx = 1 - this.active;
    const idle = this.slots[idleIdx];
    if (this.cfg.gapless && this.armed && idle.el.dataset.trackId === this.armed.id && idle.el.readyState >= 2) {
      const upcoming = this.armed;
      try {
        idle.el.currentTime = 0;
      } catch {
        /* ignore */
      }
      idle.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      idle.gain.gain.setValueAtTime(1, this.ctx.currentTime);
      const from = this.slots[this.active];
      from.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      from.gain.gain.setValueAtTime(1, this.ctx.currentTime);
      void idle.el.play().catch(() => undefined);
      this.active = idleIdx;
      this.current = upcoming;
      this.armed = null;
      this.emit(true);
      this.onAdvance?.("gapless");
      return;
    }
    this.stopClock();
    this.emit(true);
    this.onEnded?.();
  }

  private checkSilence() {
    if (!this.analyser) return;
    const now = performance.now();
    if (now - this.lastSilenceCheck < 220) return;
    this.lastSilenceCheck = now;
    const buf = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const x = (buf[i] - 128) / 128;
      sum += x * x;
    }
    const rms = Math.sqrt(sum / buf.length);
    const el = this.slots[this.active]?.el;
    if (!el) return;
    if (rms < 0.0022) {
      if (this.silenceSince === null) this.silenceSince = now;
      else if (now - this.silenceSince > 900 && el.currentTime > 2 && el.currentTime < el.duration - 3) {
        this.seek(el.currentTime + 2);
        this.silenceSince = now;
      }
    } else {
      this.silenceSince = null;
    }
  }

  /** Live FFT bins for the visualizer. */
  getSpectrum(): Uint8Array {
    if (!this.analyser) return new Uint8Array(0);
    this.analyser.getByteFrequencyData(this.spectrum);
    return this.spectrum;
  }

  /** RMS and peak of what is actually leaving the graph, in dBFS. */
  private levels(): { rmsDb: number | null; peakDb: number | null } {
    if (!this.analyser) return { rmsDb: null, peakDb: null };
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const x = buf[i];
      sum += x * x;
      const a = Math.abs(x);
      if (a > peak) peak = a;
    }
    const toDb = (v: number) => (v > 0 ? 20 * Math.log10(v) : Number.NEGATIVE_INFINITY);
    return { rmsDb: toDb(Math.sqrt(sum / buf.length)), peakDb: toDb(peak) };
  }

  diagnostics() {
    const el = this.directMode ? this.directEl : this.slots[this.active]?.el;
    const src = this.ytMode && this.ytVideoId
      ? `https://www.youtube.com/watch?v=${this.ytVideoId}`
      : (el?.currentSrc || this.current?.src || "");
    const format = this.ytMode ? "YouTube (full song)" : (/\.m4a|\.mp4/i.test(src) ? "AAC (MPEG-4)" : /\.mp3/i.test(src) ? "MP3" : /\.flac/i.test(src) ? "FLAC" : /\.wav/i.test(src) ? "WAV" : "AAC");
    const levels = this.levels();
    return {
      format,
      sampleRate: this.ctx?.sampleRate ?? 0,
      channels: this.analyser?.channelCount ?? 2,
      state: this.ctx?.state ?? "idle",
      buffered: el?.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0,
      readyState: el?.readyState ?? 0,
      playbackRate: el?.playbackRate ?? 1,
      source: src,
      // The Web Audio graph and its output, for the Audio Pipeline panel.
      graphSampleRate: this.ctx?.sampleRate ?? 0,
      baseLatency: this.ctx?.baseLatency ?? null,
      outputLatency: this.ctx?.outputLatency ?? null,
      maxChannelCount: this.ctx?.destination.maxChannelCount ?? null,
      mastered: this.master?.gain.value ?? null,
      eqEnabled: this.eqEnabled,
      bitExact: this.bitExact,
      stereoWidth: this.stereoWidth,
      outputSinkId: this.outputSinkId,
      slots: this.slots.length,
      armed: Boolean(this.armed),
      rmsDb: levels.rmsDb,
      peakDb: levels.peakDb,
    };
  }
}

const CORS_CACHE_TTL = 10 * 60 * 1000;
const corsCache = new Map<string, { ok: boolean; at: number }>();

async function corsAllowed(url: string): Promise<boolean> {
  let host = url;
  try { host = new URL(url).host; } catch { /* keep */ }
  const cached = corsCache.get(host);
  if (cached && Date.now() - cached.at < CORS_CACHE_TTL) return cached.ok;
  let ok = true;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1200);
  try {
    await fetch(url, { method: "GET", mode: "cors", cache: "no-store", signal: ctrl.signal, headers: { Range: "bytes=0-0" } });
  } catch (err) {
    // A slow answer is not proof of failure: start on the graph path and fall
    // back to direct playback if the element errors.
    ok = err instanceof Error && err.name === "AbortError";
  } finally {
    clearTimeout(t);
  }
  corsCache.set(host, { ok, at: Date.now() });
  return ok;
}

export const engine = new AudioEngine();

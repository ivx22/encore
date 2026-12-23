(() => {
  function songKey(url, meta, src, last) {
    const host = url.hostname.replace(/^(www|m)\./, ""), title = meta?.title?.trim();
    if (/^youtube(-nocookie)?\.com$/.test(host)) {
      const id = (url.pathname === "/watch" && url.searchParams.get("v")) || /^\/(?:shorts|embed|live)\/([\w-]{6,})/.exec(url.pathname)?.[1];
      if (id) return "yt:" + id;
      return last?.key && last.title && last.title === title ? last.key : null;
    }
    if (title) return `ms:${title}|${meta.artist || ""}`.toLowerCase();
    if (/^https?:/.test(src)) { const f = new URL(src); return "url:" + f.host + f.pathname + (f.search ? "@" + url.pathname : ""); }
    return src && url.pathname !== "/" ? "page:" + url.host + url.pathname + url.search : null;
  }

  class SongMap {
    constructor(dur, v) { this.dur = dur; this.step = .2; this.SILENT = -99; this.v = v || new Array(Math.ceil(dur / this.step)).fill(null); this.last = null; }
    static from(saved) { return new SongMap(saved.dur, saved.v.map((x) => (x === null || x === -99 ? x : x / 10))); }
    get saved() { return { dur: this.dur, v: this.v.map((x) => (x === null || x === -99 ? x : Math.round(x * 10))) }; }
    get heard() { return this.v.reduce((n, x) => n + (x !== null), 0) * this.step; }
    fits(dur) { return Math.abs(dur - this.dur) < 1.5; }
    add(t, x) {
      const i = Math.floor(t / this.step), from = this.last !== null && i > this.last && i - this.last <= 6 ? this.last + 1 : i;
      this.last = i;
      for (let j = from; j <= i && j < this.v.length; j++) { const was = this.v[j]; this.v[j] = x === null ? was ?? this.SILENT : was === null || was === this.SILENT ? x : was * .7 + x * .3; }
    }
  }

  class SongMemory {
    constructor(set) { this.key = this.entry = null; this.base = this.start = { set, held: [] }; }
    async open(key) {
      this.flush(); this.key = key;
      const id = "song:" + key, all = key ? await browser.storage.local.get([id, "map:" + key]) : {}, got = all[id];
      if (this.key !== key) return null;
      this.entry = got || null; this.map = got && all["map:" + key] ? SongMap.from(all["map:" + key]) : null; this.start = this.base;
      return got ? { ...got, set: { ...globalThis.Encore.DEFAULTS, ...got.set, on: this.base.set.on } } : { ...this.base, loop: null, auto: null };
    }
    keep(now) {
      if (!this.entry) { this.base = { set: now.set, held: now.held }; return; }
      this.base = { ...this.base, set: { ...this.base.set, on: now.set.on } };
      this.write(now);
    }
    remember(now) {
      const { set, held } = this.start;
      this.base = { held, set: { ...set, on: now.set.on, auto: now.set.auto || set.auto, intensity: now.set.intensity } };
      this.write(now);
    }
    write(now) {
      this.entry = now; clearTimeout(this.timer);
      const id = "song:" + this.key;
      this.pending = () => browser.storage.local.set({ [id]: now });
      this.timer = setTimeout(() => this.flush(), 300);
    }
    flush() { clearTimeout(this.timer); const go = this.pending; this.pending = null; go?.(); }
    saveMap(map) {
      if (!this.entry || !this.key || (this.map && this.map !== map && !this.map.fits(map.dur) && this.map.heard >= map.heard)) return;
      this.map = map; browser.storage.local.set({ ["map:" + this.key]: map.saved });
    }
    forget() { clearTimeout(this.timer); this.pending = this.entry = null; this.map = null; return browser.storage.local.remove(["song:" + this.key, "map:" + this.key]); }
  }

  globalThis.Encore = Object.assign(globalThis.Encore || {}, { SongMemory, SongMap, songKey });
})();

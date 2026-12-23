(() => {
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v) => Math.max(0, Math.min(1, v));
  const FLAT = [0, 0, 0, 0, 0, 0], AIR = [1, 0, -1, 0, 1.5, 2];

  const scene = (env, rest, lift, fixed = {}, tape = 0) => ({ env, fixed, tape,
    rest: { amount: .4, seatY: .12, bass: .1, ...rest }, lift: { amount: .9, seatY: .15, bass: .28, ...lift } });
  const SCENES = {
    calm: [
      scene("hall", { amount: .4, bass: .05 }, { amount: .8, seatY: .2, bass: .15 }),
      scene("bar", { amount: .5, bass: .1 }, { amount: .9, bass: .2 }),
      scene("cathedral", { amount: .3 }, { amount: .6, bass: .15 }, { speed: .9, link: true }),
      scene("hall", { amount: .35, bass: .05 }, { amount: .65, bass: .15 }, { spin: .4 })
    ],
    warm: [scene("arena", {}, {}), scene("stadium", { amount: .35 }, { amount: .85 }), scene("arena", { amount: .25 }, {}, {}, .6), scene("club", {}, {})],
    anthem: [scene("stadium", {}, { amount: .95 }), scene("stadium", { amount: .2 }, { amount: 1, bass: .35 }, {}, .6), scene("festival", { amount: .5 }, { amount: 1, bass: .38 }), scene("arena", {}, { bass: .32 })],
    dance: [scene("club", { amount: .45, bass: .2 }, { bass: .42 }), scene("festival", { amount: .4, bass: .15 }, { amount: 1, bass: .45 }), scene("underground", { amount: .4, bass: .2 }, { amount: .85, bass: .42 }), scene("club", { amount: .25 }, { bass: .45 }, {}, .6)],
    talk: [scene("none", { amount: 0, seatY: .35, bass: 0 }, { amount: 0, seatY: .35, bass: 0 })]
  };
  const DRIVE = { calm: .4, warm: .85, anthem: 1, dance: 1, talk: 0 };
  const MOODS = { calm: "Quiet, gentle song", warm: "Mid-energy song", anthem: "Big, energetic song", dance: "Beat-driven song", talk: "Sounds like talking" };

  function measure(l, r, sr) {
    const n = l.length, kl = 1 - Math.exp(-2 * Math.PI * 150 / sr), kh = 1 - Math.exp(-2 * Math.PI * 4000 / sr), step = Math.floor(n / 8);
    let a = 0, b = 0, mid = 0, side = 0, low = 0, high = 0, peak = 0, hits = 0, prev = 0, part = 0;
    for (let i = 0; i < n; i++) {
      const m = (l[i] + r[i]) / 2, s = (l[i] - r[i]) / 2, x = Math.abs(m);
      a += kl * (m - a); b += kh * (m - b);
      mid += m * m; side += s * s; low += a * a; high += (m - b) * (m - b); part += (m - a) * (m - a);
      if (x > peak) peak = x;
      if ((i + 1) % step === 0) { if (prev && part > prev * 2.2 && part > step * 1e-6) hits++; prev = prev ? prev * .5 + part * .5 : part; part = 0; }
    }
    const e = mid + 1e-12;
    return { loud: 10 * Math.log10(e / n), low: Math.sqrt(low / e), high: Math.sqrt(high / e), width: Math.sqrt(side / (e + side)), crest: 20 * Math.log10((peak + 1e-9) / Math.sqrt(e / n)), hits };
  }
  const silent = (f) => f.loud < -55;
  const intensity = (f) => f.loud + 14 * Math.min(.6, f.high) + 1.2 * Math.min(3, f.hits) + 5 * f.width;

  function summary(frames) {
    const live = frames.filter((f) => !silent(f)), n = live.length || 1, avg = (k) => live.reduce((s, f) => s + f[k], 0) / n;
    const lows = live.map((f) => f.low * 10 ** (f.loud / 20)), ml = lows.reduce((s, v) => s + v, 0) / n;
    const pulse = Math.sqrt(lows.reduce((s, v) => s + (v - ml) ** 2, 0) / n) / (ml + 1e-9);
    return { loud: avg("loud"), low: avg("low"), high: avg("high"), width: avg("width"), crest: avg("crest"), hits: avg("hits"), pulse };
  }
  function moodOf(s) {
    const energy = clamp(.4 * clamp(s.hits / 1.2) + .4 * clamp((s.high - .05) / .25) + .2 * clamp((s.loud + 32) / 18));
    let mood = energy < .34 ? "calm" : energy < .5 ? "warm" : "anthem";
    if (s.width < .08 && s.hits > .6 && s.crest > 11 && s.low < .6) mood = "talk";
    else if (energy >= .4 && s.low > .5 && s.pulse > .6) mood = "dance";
    return { mood, energy };
  }

  class Director {
    constructor() { this.prefer = this.plan = this.planned = null; this.now = 0; this.take = 0; this.scene = null; this.sceneMood = null; this.intensity = .5; this.newSong(); }
    newSong() { this.frames = []; this.trace = []; this.heard = 0; this.mood = null; this.fast = null; this.recent = []; this.known = null; this.level = this.rise = 0; this.bigTime = this.dip = 0; this.big = false; this.since = 0; this.lift = 0; this.checks = [6, 20, 45]; this.take = 0;
      if (this.prefer) { this.mood = this.prefer.mood; this.take = this.prefer.take; this.pick(); }
    }
    get verdict() { return this.mood && this.mood !== "talk" && (this.take || !this.checks.length) ? { mood: this.mood, take: this.take, loud: this.stats?.loud ?? this.prefer?.loud } : this.prefer; }
    another() { if (this.mood) { this.take++; this.pick(); if (this.prefer) this.prefer = this.verdict; } }
    pick() { const list = SCENES[this.mood]; this.sceneMood = this.mood; this.scene = list[this.take % list.length]; }

    seek(t) { this.now = t; this.planned = t !== null && this.plan ? this.plan.at(t + .35) : null; }
    get open() { return this.planned ?? this.big; }
    push(f, dt) {
      if (silent(f)) return this.glide(0, dt);
      this.heard += dt; this.since += dt;
      this.frames.push(f); if (this.frames.length > 600) this.frames.shift();
      const x = intensity(f);
      this.fast = this.fast === null ? x : lerp(this.fast, x, 1 - Math.exp(-dt / 1.2));
      const z = this.follow(this.fast, dt);
      if (this.checks.length && this.heard >= this.checks[0]) {
        this.checks.shift(); this.stats = summary(this.frames);
        const { mood, energy } = moodOf(this.stats); this.stats.energy = energy;
        if (mood !== this.mood && !this.prefer) { this.mood = mood; this.take = 0; this.pick(); }
      }
      this.trace.push([+z.toFixed(2), this.open ? 1 : 0, +this.fast.toFixed(1)]); if (this.trace.length > 400) this.trace.shift();
      this.glide(this.open ? 1 : 0, dt);
    }
    follow(x, dt) {
      this.recent.push([this.heard, x]); while (this.recent[0][0] < this.heard - 25) this.recent.shift();
      const sorted = this.recent.map((p) => p[1]).sort((a, b) => a - b), base = sorted[Math.floor(sorted.length * .4)];
      if (this.big) {
        if (this.since > 1.5) { this.bigTime += dt; this.level += (x - this.level) * Math.max(dt / this.bigTime, dt / 12); }
        this.dip = x < this.level - 1.35 ? this.dip + dt : 0;
        const stale = this.since > 32;
        if (stale || (this.since > 4 && this.dip > 2)) { this.big = false; this.since = 0; this.known = stale ? null : this.level; this.rise = 0; }
      } else if (this.heard > 14 && this.since > 4) {
        const back = this.known !== null && x > this.known - .5 && x > base + 1.2;
        this.rise = x > base + 1.9 || back ? this.rise + dt : Math.max(0, this.rise - dt / 2);
        if (this.rise > 1.3) { this.big = true; this.since = 0; this.level = x; this.bigTime = this.dip = 0; }
      }
      return (x - base) / 1.9;
    }
    glide(to, dt) { this.lift = lerp(this.lift, to, 1 - Math.exp(-dt / (to > this.lift ? (this.planned === null ? .5 : .3) : 1.8))); if (Math.abs(this.lift - to) < .01) this.lift = to; }

    get patch() {
      const out = settings(this.scene, this.lift, this.sceneMood, this.intensity, this.stats?.loud ?? this.prefer?.loud);
      if (this.planned === false && this.sceneMood === "dance") out.thin = this.plan.thin(this.now);
      return out;
    }
    get note() {
      if (!this.mood) return "Listening to the song…";
      return describe(this.mood, this.scene, this.open);
    }
  }
  function settings(sc, t, mood, force = .5, loud = -30) {
    if (!sc) return { env: "none", bass: 0, width: 1, spin: 0, eq: FLAT, punch: 0, boost: 0 };
    const push = lerp(.35, 1.65, force) * (DRIVE[mood] ?? 1), ease = 1 - .75 * clamp((loud + 18) / 5);
    const mix = (rest, lift, digits = 2) => +lerp(rest, lift, t).toFixed(digits);
    const out = { env: sc.env, seatX: 0, spin: 0, ...sc.fixed };
    out.amount = mix(sc.rest.amount * lerp(1.1, .8, force), Math.min(1, sc.lift.amount * lerp(.75, 1.15, force)));
    out.seatY = mix(sc.rest.seatY, sc.lift.seatY);
    out.bass = mix(sc.rest.bass * ease, Math.min(1, sc.lift.bass * lerp(.6, 1.5, force) * ease));
    out.width = mix(Math.max(.4, 1 - .35 * push), Math.min(1.8, 1 + .5 * push));
    out.punch = mix(.1 * push * ease, Math.min(1, .3 * push * push * ease));
    out.boost = mix(-1.2 * push, .8 * push * ease, 1);
    out.eq = AIR.map((v) => mix(0, v * push * ease, 1));
    if (sc.tape) out.lofi = mix(sc.tape, 0);
    return out;
  }
  function describe(mood, sc, big) {
    if (mood === "talk") return "Sounds like talking, so Auto is leaving it alone.";
    const v = globalThis.Encore.VENUES.find((x) => x.id === sc.env).name.toLowerCase();
    return big ? `${mood === "calm" ? "Swelling" : "Big moment"}: opening up the ${v}.` : `${MOODS[mood]}: ${v}${sc.tape ? ", cassette verse" : sc.fixed.speed ? ", slowed" : sc.fixed.spin ? ", drifting" : ""}.`;
  }

  function sections(x, fps) {
    const W = Math.round(1.2 * fps);
    if (!x.some((v) => v !== null)) return { big: x.map(() => false) };
    const smooth = x.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - W); j <= Math.min(x.length - 1, i + W); j++) if (x[j] !== null) { s += x[j]; n++; } return n ? s / n : null; });
    const ok = smooth.filter((v) => v !== null).sort((a, b) => a - b), avg = (a) => a.reduce((t, v) => t + v, 0) / (a.length || 1);
    let lo = ok[Math.floor(ok.length * .2)], hi = ok[Math.floor(ok.length * .9)];
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, below = ok.filter((v) => v <= m), above = ok.filter((v) => v > m); if (below.length) lo = avg(below); if (above.length) hi = avg(above); }
    const gap = hi - lo, mid = (hi + lo) / 2, big = []; let on = false;
    for (const v of smooth) { on = gap > 1.7 && v !== null && v > mid + (on ? -.15 : .15) * gap; big.push(on); }
    for (const val of [false, true]) for (let i = 0; i < big.length;) {
      let j = i; while (j < big.length && big[j] === big[i]) j++;
      if (big[i] === val && j - i < 5 * fps && i > 0 && j < big.length) big.fill(!val, i, j);
      i = j;
    }
    return { big };
  }
  function thinning(big, i, fps) {
    const n = Math.round(1.6 * fps); let left = 0;
    while (left < n && big[i + left] === false) left++;
    return left < n && i + left < big.length ? +(1 - left / n).toFixed(2) : 0;
  }
  function planMap(map) {
    const v = map.v, fps = 1 / map.step, half = Math.round(fps);
    if (map.heard < Math.min(45, map.dur * .7) || map.heard < map.dur * .5) return null;
    const { big } = sections(v.map((x) => (x === null || x === map.SILENT ? null : x)), fps);
    if (!big.includes(true)) return null;
    const known = v.map((_, i) => { let n = 0, all = 0; for (let j = Math.max(0, i - half); j <= Math.min(v.length - 1, i + half); j++) { all++; if (v[j] !== null) n++; } return n / all > .7; });
    const at = (t) => Math.max(0, Math.floor(t * fps + 1e-6));
    return { big, heard: map.heard, at: (t) => (known[at(t)] ? big[at(t)] : null), thin: (t) => thinning(big, at(t), fps) };
  }

  function planSong(left, right, sr) {
    const hop = Math.floor(sr / 10), size = Math.floor(sr * .085), frames = [];
    for (let i = 0; i + size <= left.length; i += hop) frames.push(measure(left.subarray(i, i + size), right.subarray(i, i + size), sr));
    const heard = frames.filter((f) => !silent(f));
    if (!heard.length) return null;
    const { big } = sections(frames.map((f) => (silent(f) ? null : intensity(f))), 10);
    const lift = []; let l = 0;
    for (let i = 0; i < big.length; i++) { const to = big[Math.min(big.length - 1, i + 3)] ? 1 : 0; l = lerp(l, to, 1 - Math.exp(-.1 / (to > l ? .3 : 1))); lift.push(l); }
    const stats = summary(frames), { mood, energy } = moodOf(stats); stats.energy = energy;
    const at = (t) => Math.max(0, Math.min(lift.length - 1, Math.floor(t * 10)));
    return { mood, stats, big,
      scene: (take) => SCENES[mood][take % SCENES[mood].length],
      patch(t, take, force) {
        const out = settings(this.scene(take), lift[at(t)], mood, force, stats.loud);
        if (mood === "dance" && !big[at(t)]) out.thin = thinning(big, at(t), 10);
        return out;
      },
      note(t, take) { return describe(mood, this.scene(take), big[at(t)]); } };
  }

  globalThis.Encore = Object.assign(globalThis.Encore || {}, { Director, measure, planSong, planMap, intensity, silent, moodOf });
})();

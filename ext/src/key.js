(() => {
  const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const MAJOR = [.748, .06, .488, .082, .67, .46, .096, .715, .104, .366, .057, .4], MINOR = [.712, .084, .474, .618, .049, .46, .105, .747, .404, .067, .133, .33];
  const RATE = 11025, BIG = 8192, SMALL = 512, HOP = 128, KEEP = 40;

  const tables = {};
  function spectrum(x, from, n) {
    const t = tables[n] ||= { cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)), sin: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n)), win: Float64Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n)) };
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = x[from + i] * t.win[i];
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const v = re[i]; re[i] = re[j]; re[j] = v; } }
    for (let s = 2; s <= n; s <<= 1) { const h = s / 2, k = n / s; for (let i = 0; i < n; i += s) for (let j = 0; j < h; j++) { const c = t.cos[j * k], q = -t.sin[j * k], a = i + j, b = a + h, u = re[b] * c - im[b] * q, v = re[b] * q + im[b] * c; re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v; } }
    const out = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i], im[i]);
    return out;
  }

  class Tuner {
    constructor(sr) { this.step = Math.max(1, Math.round(sr / RATE)); this.rate = sr / this.step; this.buf = new Float32Array(0); this.left = []; this.notes = new Float64Array(120); this.onsets = []; this.keyAt = this.beatAt = 0; this.heard = 0; }
    push(x) {
      const { step } = this, joined = this.left.length ? Float32Array.from([...this.left, ...x]) : x, n = Math.floor(joined.length / step);
      this.left = [...joined.subarray(n * step)];
      const more = new Float32Array(n); let e = 0;
      for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < step; j++) s += joined[i * step + j]; more[i] = s / step; e += more[i] ** 2; }
      if (n && e / n > 1e-7) this.heard += n / this.rate;
      const buf = new Float32Array(this.buf.length + n); buf.set(this.buf); buf.set(more, this.buf.length); this.buf = buf;
      for (; this.keyAt + BIG <= buf.length; this.keyAt += BIG / 2) this.tones(spectrum(buf, this.keyAt, BIG));
      for (; this.beatAt + SMALL <= buf.length; this.beatAt += HOP) this.beat(spectrum(buf, this.beatAt, SMALL));
      const done = Math.min(this.keyAt, this.beatAt); this.buf = buf.slice(done); this.keyAt -= done; this.beatAt -= done;
    }
    tones(m) {
      const hz = this.rate / BIG, lo = Math.ceil(65 / hz), hi = Math.floor(2100 / hz), found = []; let sum = 0;
      for (let i = lo; i < hi; i++) if (m[i] > m[i - 1] && m[i] >= m[i + 1] && m[i] > 1e-3) {
        const a = Math.log(m[i - 1] + 1e-9), b = Math.log(m[i]), c = Math.log(m[i + 1] + 1e-9), f = (i + (a - c) / (2 * (a - 2 * b + c) || 1)) * hz, w = Math.sqrt(m[i]);
        found.push([((12 * Math.log2(f / 440) + 69) % 12 + 12) % 12, w]); sum += w;
      }
      for (const [p, w] of found) this.notes[Math.round(p * 10) % 120] += w / sum;
    }
    beat(m) {
      const now = m.map((v) => Math.log(1 + 100 * v)); let up = 0;
      if (this.last) for (let i = 1; i < now.length; i++) up += Math.max(0, now[i] - this.last[i]);
      this.last = now; this.onsets.push(up); if (this.onsets.length > KEEP * this.rate / HOP) this.onsets.shift();
    }
    get key() {
      let c = 0, s = 0; this.notes.forEach((v, i) => { c += v * Math.cos(2 * Math.PI * i / 10); s += v * Math.sin(2 * Math.PI * i / 10); });
      const off = Math.atan2(s, c) / (2 * Math.PI) * 10, chroma = new Array(12).fill(0);
      this.notes.forEach((v, i) => { const p = (i - off) / 10, d = Math.abs(p - Math.round(p)); chroma[(Math.round(p) + 12) % 12] += v * Math.max(0, 1 - d * 2.2); });
      const fit = (profile, root) => { const p = chroma.map((_, i) => profile[(i - root + 12) % 12]), mp = p.reduce((a, b) => a + b) / 12, mc = chroma.reduce((a, b) => a + b) / 12; let xy = 0, xx = 0, yy = 0; for (let i = 0; i < 12; i++) { xy += (p[i] - mp) * (chroma[i] - mc); xx += (p[i] - mp) ** 2; yy += (chroma[i] - mc) ** 2; } return xy / Math.sqrt(xx * yy + 1e-12); };
      const all = []; for (let r = 0; r < 12; r++) all.push({ root: r, minor: false, fit: fit(MAJOR, r) }, { root: r, minor: true, fit: fit(MINOR, r) });
      all.sort((a, b) => b.fit - a.fit);
      const was = all.findIndex((k) => k.root === this.said?.root && k.minor === this.said.minor);
      if (was > 0 && all[0].fit - all[was].fit < .05) all.unshift(...all.splice(was, 1));
      this.said = all[0];
      return { ...all[0], sure: all[0].fit > .55 && all[0].fit - all[1].fit > .04, next: all[1] };
    }
    get bpm() {
      const fps = this.rate / HOP, raw = this.onsets, W = Math.round(fps * .5), n = raw.length;
      const sums = [0]; for (const v of raw) sums.push(sums.at(-1) + v);
      const x = raw.map((v, i) => { const a = Math.max(0, i - W), b = Math.min(n, i + W); return Math.max(0, v - (sums[b] - sums[a]) / (b - a)); });
      const top = Math.min(n - 1, Math.ceil(fps * 60 / 45 * 4)), ac = new Float64Array(top + 2);
      for (let l = 0; l <= top; l++) { let s = 0; for (let i = l; i < n; i++) s += x[i] * x[i - l]; ac[l] = s / (n - l); }
      const mean = ac.reduce((a, b) => a + b, 0) / ac.length, at = (l) => { const i = Math.floor(l), f = l - i; return i < top ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
      const score = (bpm) => { const l = fps * 60 / bpm; let s = 0; for (let k = 1; k <= 4; k++) s += at(l * k) - mean; return s / 4 / (ac[0] - mean + 1e-9); };
      let best = { bpm: 0, s: -9 }; for (let b = 50; b <= 210; b += .25) { const s = score(b), v = s * Math.exp(-.5 * (Math.log2(b / 118) / .8) ** 2); if (v > best.s) best = { bpm: b, s: v, raw: s }; }
      return { bpm: best.bpm, sure: best.raw > .12, strength: best.raw };
    }
    result() { return this.heard < 8 ? null : { key: this.key, bpm: this.bpm, heard: this.heard }; }
  }
  const keyName = (k, shift = 0) => `${NAMES[((k.root + shift) % 12 + 12) % 12]} ${k.minor ? "minor" : "major"}`;
  function original({ key, bpm }, speed, link) {
    const back = link ? -Math.round(12 * Math.log2(speed)) : 0, turn = (k) => ({ ...k, root: ((k.root + back) % 12 + 12) % 12 });
    return { key: { ...turn(key), next: turn(key.next) }, bpm: { ...bpm, bpm: bpm.bpm / speed } };
  }
  globalThis.Encore = Object.assign(globalThis.Encore || {}, { Tuner, keyName, original });
})();

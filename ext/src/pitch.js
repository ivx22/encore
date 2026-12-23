// This one file is loaded both as an AudioWorklet module and as a content script
// (for the ScriptProcessor fallback on pages whose CSP blocks worklets).
(() => {
  const N = 4096, HALF = N / 2, IN = 16384, OUT = 32768, TAPS = 16, PHASES = 256;
  const TAU = 2 * Math.PI;

  const cosT = new Float64Array(HALF), sinT = new Float64Array(HALF);
  for (let i = 0; i < HALF; i++) { cosT[i] = Math.cos(TAU * i / N); sinT[i] = Math.sin(TAU * i / N); }
  const rev = new Uint16Array(N);
  for (let i = 0, b = Math.log2(N); i < N; i++) {
    let r = 0;
    for (let j = 0; j < b; j++) if (i & (1 << j)) r |= 1 << (b - 1 - j);
    rev[i] = r;
  }
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(TAU * i / N);

  const sinc = new Float32Array((PHASES + 1) * TAPS);
  for (let p = 0; p <= PHASES; p++) {
    let sum = 0;
    for (let t = 0; t < TAPS; t++) {
      const x = t - (TAPS / 2 - 1) - p / PHASES;
      const w = 0.5 + 0.5 * Math.cos(TAU * x / (TAPS + 1));
      const v = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
      sinc[p * TAPS + t] = v; sum += v;
    }
    for (let t = 0; t < TAPS; t++) sinc[p * TAPS + t] /= sum;
  }

  function fft(re, im, sign) {
    for (let i = 0; i < N; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= N; size <<= 1) {
      const h = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) {
        for (let j = 0, k = 0; j < h; j++, k += step) {
          const c = cosT[k], s = sign * sinT[k], a = i + j, b = a + h;
          const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  class PitchCore {
    constructor() {
      this.inL = new Float32Array(IN); this.inR = new Float32Array(IN); this.inW = N;
      this.outL = new Float32Array(OUT); this.outR = new Float32Array(OUT);
      this.re = new Float64Array(N); this.im = new Float64Array(N);
      this.mag = new Float64Array(HALF + 1); this.prevMag = new Float64Array(HALF + 1);
      this.phase = new Float64Array(HALF + 1); this.prevPhase = new Float64Array(HALF + 1);
      this.synth = new Float64Array(HALF + 1);
      this.rot = new Float64Array(HALF + 1); this.peaks = new Int32Array(HALF);
      this.active = false; this.mix = 0; this.ratio = 1;
    }

    start() {
      this.outL.fill(0); this.outR.fill(0);
      this.ana = this.inW - N; this.prevAna = -1; this.outW = 0; this.read = 0; this.carry = 0;
      this.warm = N; this.active = true;
    }

    frame(ratio) {
      const { re, im, mag, prevMag, phase, prevPhase, synth, rot, peaks } = this;
      const hs = Math.max(1, Math.round(Math.min(1, ratio) * N / 4));
      let reset = false;
      const latest = this.inW - N;
      if (this.ana > latest) this.ana = latest;
      if (latest - this.ana > 3072) { this.ana = latest; reset = true; }
      const ha = this.ana - this.prevAna;
      if (this.prevAna < 0 || ha <= 0 || ha > N / 2) reset = true;

      for (let i = 0; i < N; i++) {
        const j = (this.ana + i) & (IN - 1);
        re[i] = this.inL[j] * win[i]; im[i] = this.inR[j] * win[i];
      }
      fft(re, im, -1);

      for (let k = 0; k <= HALF; k++) {
        const n = (N - k) & (N - 1);
        const lr = (re[k] + re[n]) / 2, li = (im[k] - im[n]) / 2;
        const rr = (im[k] + im[n]) / 2, ri = (re[n] - re[k]) / 2;
        mag[k] = lr * lr + li * li + rr * rr + ri * ri;
        phase[k] = Math.atan2(li + 0.8 * ri, lr + 0.8 * rr);
      }

      if (reset) rot.fill(0);
      else {
        let count = 0;
        for (let k = 2; k < HALF - 1; k++) {
          const m = mag[k];
          if (m > mag[k - 1] && m >= mag[k + 1] && m > mag[k - 2] && m >= mag[k + 2]) peaks[count++] = k;
        }
        let from = 0;
        for (let i = 0; i < count; i++) {
          const p = peaks[i];
          let to = HALF + 1;
          if (i + 1 < count) {
            to = p + 1;
            for (let k = p + 1, low = Infinity; k < peaks[i + 1]; k++) if (mag[k] < low) { low = mag[k]; to = k; }
          }
          let theta = 0;
          if (mag[p] < 12 * prevMag[p]) {
            const w = TAU * p / N;
            let d = phase[p] - prevPhase[p] - w * ha;
            d -= TAU * Math.round(d / TAU);
            theta = synth[p] + (w + d / ha) * hs - phase[p];
          }
          for (let k = from; k < to; k++) rot[k] = theta;
          from = to;
        }
        if (!count) rot.fill(0);
      }

      const top = Math.min(HALF, Math.floor(HALF / Math.max(1, ratio)));
      for (let k = 0; k <= HALF; k++) {
        const s = phase[k] + rot[k];
        synth[k] = s - TAU * Math.round(s / TAU);
        prevPhase[k] = phase[k]; prevMag[k] = mag[k];
        const n = (N - k) & (N - 1);
        if (k >= top) { re[k] = im[k] = re[n] = im[n] = 0; continue; }
        if (k === 0) continue;
        const c = Math.cos(rot[k]), q = Math.sin(rot[k]);
        const a = re[k], b = im[k], e = re[n], f = im[n];
        re[k] = a * c - b * q; im[k] = a * q + b * c;
        re[n] = e * c + f * q; im[n] = f * c - e * q;
      }
      fft(re, im, 1);

      const g = hs / (0.375 * N) / N;
      for (let i = 0; i < N; i++) {
        const j = (this.outW + i) & (OUT - 1), w = win[i] * g;
        this.outL[j] += re[i] * w; this.outR[j] += im[i] * w;
      }
      this.outW += hs;
      this.prevAna = this.ana;
      const want = hs / ratio + this.carry, hop = Math.round(want);
      this.carry = want - hop;
      this.ana += hop;
    }

    process(iL, iR, oL, oR, n, ratio) {
      for (let i = 0; i < n; i++) {
        const j = (this.inW + i) & (IN - 1);
        this.inL[j] = iL[i]; this.inR[j] = iR[i];
      }
      this.inW += n;
      const want = Math.abs(ratio - 1) > 1e-4;
      if (want) { this.ratio = ratio; if (!this.active) this.start(); }
      if (!this.active) { oL.set(iL); oR.set(iR); return; }

      const r = this.ratio;
      for (let i = 0; i < n; i++) {
        const base = Math.floor(this.read);
        while (base + TAPS / 2 >= this.outW) this.frame(r);
        const row = Math.round((this.read - base) * PHASES) * TAPS;
        let l = 0, q = 0;
        for (let t = 0; t < TAPS; t++) {
          const at = base + t - (TAPS / 2 - 1);
          if (at < 0) continue;
          const j = at & (OUT - 1);
          l += this.outL[j] * sinc[row + t]; q += this.outR[j] * sinc[row + t];
        }
        const next = this.read + r;
        for (let k = base; k < Math.floor(next); k++) {
          const at = k - TAPS / 2;
          if (at >= 0) this.outL[at & (OUT - 1)] = this.outR[at & (OUT - 1)] = 0;
        }
        this.read = next;
        if (this.warm > 0) this.warm--;
        const target = want && !this.warm ? 1 : 0;
        this.mix += Math.max(-0.001, Math.min(0.001, target - this.mix));
        const m = this.mix;
        oL[i] = iL[i] * (1 - m) + l * m; oR[i] = iR[i] * (1 - m) + q * m;
      }
      if (!want && this.mix <= 0) this.active = false;
    }
  }

  class LimitCore {
    constructor(sr, ceiling = .97) {
      this.c = ceiling; this.n = Math.round(sr * .004); this.rel = 1 - Math.exp(-1 / (sr * .09));
      this.l = new Float32Array(this.n); this.r = new Float32Array(this.n);
      this.box = new Float32Array(this.n).fill(1); this.sum = this.n; this.held = 1; this.t = 0;
      this.qv = new Float32Array(this.n + 1); this.qt = new Float64Array(this.n + 1); this.head = 0; this.size = 0;
    }
    process(iL, iR, oL, oR, len) {
      const { n, c, qv, qt } = this, cap = n + 1;
      for (let i = 0; i < len; i++, this.t++) {
        const peak = Math.max(Math.abs(iL[i]), Math.abs(iR[i])), need = peak > c ? c / peak : 1;
        while (this.size && qv[(this.head + this.size - 1) % cap] >= need) this.size--;
        const at = (this.head + this.size++) % cap; qv[at] = need; qt[at] = this.t;
        if (qt[this.head] <= this.t - n) { this.head = (this.head + 1) % cap; this.size--; }
        const low = qv[this.head];
        this.held = low < this.held ? low : this.held + (low - this.held) * this.rel;
        const k = this.t % n; this.sum += this.held - this.box[k]; this.box[k] = this.held;
        const g = Math.min(1, this.sum / n), l = this.l[k], r = this.r[k];
        this.l[k] = iL[i]; this.r[k] = iR[i];
        oL[i] = Math.max(-1, Math.min(1, l * g)); oR[i] = Math.max(-1, Math.min(1, r * g));
      }
      if (this.t % 4096 < len) { let s = 0; for (const v of this.box) s += v; this.sum = s; }
    }
  }

  if (typeof registerProcessor === "function") {
    registerProcessor("encore-limit", class extends AudioWorkletProcessor {
      constructor() { super(); this.core = new LimitCore(sampleRate); this.zero = new Float32Array(128); }
      process([input], [out]) {
        const l = input[0] || this.zero;
        this.core.process(l, input[1] || l, out[0], out[1], out[0].length);
        return true;
      }
    });
    registerProcessor("encore-pitch", class extends AudioWorkletProcessor {
      static get parameterDescriptors() {
        return [{ name: "ratio", defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: "k-rate" }];
      }
      constructor() { super(); this.core = new PitchCore(); this.zero = new Float32Array(128); }
      process([input], [out], params) {
        const l = input[0] || this.zero, r = input[1] || l;
        this.core.process(l, r, out[0], out[1], out[0].length, params.ratio[0]);
        return true;
      }
    });
  } else {
    globalThis.Encore = Object.assign(globalThis.Encore || {}, { PitchCore, LimitCore });
  }
})();

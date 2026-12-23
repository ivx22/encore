(() => {
  const E = globalThis.Encore;
  const lerp = (a, b, t) => a + (b - a) * t;
  const geo = (a, b, t) => a * Math.pow(b / a, t);
  const db = (v) => Math.pow(10, v / 20);

  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function impulse(ctx, v) {
    const sr = ctx.sampleRate;
    const last = v.echoes.reduce((m, e) => Math.max(m, e[0] / 1000), 0);
    const len = Math.ceil(sr * Math.max(Math.max(...v.rt) * .95, last + .2, .1));
    const buf = ctx.createBuffer(2, len, sr);
    const kLow = 1 - Math.exp(-2 * Math.PI * 250 / sr), kHigh = 1 - Math.exp(-2 * Math.PI * 3000 / sr);
    const step = v.rt.map((t) => Math.exp(-6.91 / (t * sr))), rise = Math.exp(-1 / (v.build * sr));
    const taps = rng(v.id.length * 977 + v.size * 31);
    const walls = Array.from({ length: 18 }, (_, i) => {
      const t = (v.size / 343) * (.35 + i * .16 + taps() * .2);
      return { t, g: .5 * Math.pow(.86, i) * (taps() < .5 ? -1 : 1), pan: taps() * 2 - 1 };
    });
    for (let c = 0; c < 2; c++) {
      const rand = rng(1234 + c * 7919), d = new Float32Array(len);
      let a = 0, b = 0, el = 1, em = 1, eh = 1, onset = 1;
      for (let i = 0; i < len; i++) {
        const w = rand() * 2 - 1;
        a += kLow * (w - a); b += kHigh * (w - b);
        el *= step[0]; em *= step[1]; eh *= step[2]; onset *= rise;
        d[i] = (a * 2.2 * el + (b - a) * em + (w - b) * .55 * eh) * (1 - onset) * .35;
      }
      const side = c ? 1 : -1;
      const burst = (time, gain, ms) => {
        const at = Math.floor(time * sr), n = Math.floor(ms / 1000 * sr);
        let y = 0;
        for (let i = 0; i < n && at + i < len; i++) {
          y += .35 * ((rand() * 2 - 1) - y);
          d[at + i] += y * gain * Math.exp(-5 * i / n);
        }
        if (at < len) d[at] += gain * .6;
      };
      for (const w of walls) burst(w.t, w.g * (1 + side * w.pan * .7), 3);
      for (const [ms, g, pan] of v.echoes) burst(ms / 1000, g * 1.6 * (1 + side * pan * .7), 14);
      buf.copyToChannel(d, c);
    }
    return buf;
  }

  const clips = {};
  function clip(ctx, base, name) {
    const key = name + ctx.sampleRate;
    return clips[key] ||= fetch(base + name).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch((err) => { delete clips[key]; throw err; });
  }

  function curve(drive) {
    const c = new Float32Array(1025), k = Math.tanh(drive);
    for (let i = 0; i < 1025; i++) c[i] = Math.tanh((i / 512 - 1) * drive) / k;
    return c;
  }

  class Engine {
    static async create(ctx, workletURL) {
      const e = new Engine();
      e.ctx = ctx; e.sounds = workletURL.replace("src/pitch.js", "sounds/"); e.offline = typeof ctx.startRendering === "function";
      await e.makePitch(workletURL);
      e.build();
      return e;
    }

    async makePitch(url) {
      const { ctx } = this;
      try {
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, "encore-pitch", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" });
        const ratio = node.parameters.get("ratio");
        this.pitch = node; this.pitchMode = "worklet";
        this.limiter = new AudioWorkletNode(ctx, "encore-limit", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" });
        this.setRatio = (r) => { ratio.value = r; };
      } catch (err) {
        if (this.offline) throw err;
        const size = 2048, node = ctx.createScriptProcessor(size, 2, 2), core = new E.PitchCore();
        const b = Array.from({ length: 4 }, () => new Float32Array(size));
        let r = 1;
        node.onaudioprocess = (ev) => {
          ev.inputBuffer.copyFromChannel(b[0], 0); ev.inputBuffer.copyFromChannel(b[1], 1);
          core.process(b[0], b[1], b[2], b[3], size, r);
          ev.outputBuffer.copyToChannel(b[2], 0); ev.outputBuffer.copyToChannel(b[3], 1);
        };
        this.pitch = node; this.pitchMode = "script"; this.pitchError = String(err);
        this.setRatio = (v) => { r = v; };
      }
    }

    build() {
      const { ctx } = this;
      const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
      const filter = (type, f, q = .707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
      const shaper = (d) => { const n = ctx.createWaveShaper(); n.curve = curve(d); return n; };
      const n = this.n = {};

      this.input = gain(); this.input.channelCount = 2; this.input.channelCountMode = "explicit";
      this.input.connect(this.pitch);
      if (!this.offline) {
        const raw = ctx.createChannelSplitter(2); this.input.connect(raw);
        this.rawMeters = [0, 1].map((c) => { const a = ctx.createAnalyser(); a.fftSize = 4096; raw.connect(a, c); return a; });
        this.rawL = new Float32Array(4096); this.rawR = new Float32Array(4096);
      }

      const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
      const mid = gain(), side = gain(), hl = gain(.5), hr = gain(.5), nr = gain(-.5);
      this.pitch.connect(split);
      split.connect(hl, 0); split.connect(hr, 1); split.connect(nr, 1);
      hl.connect(mid); hr.connect(mid); hl.connect(side); nr.connect(side);
      n.midFull = gain(); n.midKeep = gain(0); n.side = gain();
      const kl = filter("lowpass", 170), kh = filter("highpass", 9000), midOut = gain(), neg = gain(-1);
      mid.connect(n.midFull).connect(midOut);
      mid.connect(kl).connect(n.midKeep); mid.connect(kh).connect(n.midKeep); n.midKeep.connect(midOut);
      n.sideHp = filter("highpass", 10);
      side.connect(n.sideHp).connect(n.side);
      midOut.connect(merge, 0, 0); midOut.connect(merge, 0, 1);
      n.side.connect(merge, 0, 0); n.side.connect(neg).connect(merge, 0, 1);

      n.head = gain(); n.bass = filter("lowshelf", 95);
      const sub = filter("lowpass", 110), sat = shaper(4), harmBand = filter("bandpass", 190, .6);
      n.harm = gain(0);
      merge.connect(n.head); n.head.connect(n.bass);
      n.head.connect(sub).connect(sat).connect(harmBand).connect(n.harm);
      const eqIn = gain(); n.bass.connect(eqIn); n.harm.connect(eqIn);

      n.eq = E.EQ_BANDS.map((f, i, all) => filter(i === 0 ? "lowshelf" : i === all.length - 1 ? "highshelf" : "peaking", f, .9));
      let tail = eqIn;
      for (const f of n.eq) tail = tail.connect(f);

      n.even = ctx.createDynamicsCompressor();
      n.even.threshold.value = 0; n.even.ratio.value = 1; n.even.knee.value = 10; n.even.attack.value = .01; n.even.release.value = .3;
      tail = tail.connect(n.even);

      // Punch: a heavily compressed copy blended under the original. The original goes through an idle
      // compressor too, because compressors add a few ms of delay and the two copies must line up exactly.
      const squash = ctx.createDynamicsCompressor(), idle = ctx.createDynamicsCompressor(), blend = gain();
      squash.threshold.value = -34; squash.ratio.value = 8; squash.knee.value = 8; squash.attack.value = .008; squash.release.value = .12;
      idle.threshold.value = 0; idle.ratio.value = 1; idle.knee.value = 0;
      n.punch = gain(0); n.punchDry = gain();
      tail.connect(idle).connect(n.punchDry).connect(blend); tail.connect(squash).connect(n.punch).connect(blend);
      tail = blend;

      n.lofiHp = filter("highpass", 10); n.lofiLp = filter("lowpass", 22000, .54); n.lofiLp2 = filter("lowpass", 22000, 1.3);
      n.clean = gain(); n.warm = gain(0);
      const wob = ctx.createDelay(.05), wobLfo = ctx.createOscillator();
      wob.delayTime.value = .008; n.wob = gain(0); wobLfo.frequency.value = .9;
      wobLfo.connect(n.wob).connect(wob.delayTime); wobLfo.start();
      const program = this.program = gain();
      tail.connect(n.clean).connect(program);
      tail.connect(n.lofiHp).connect(shaper(3)).connect(n.lofiLp).connect(n.lofiLp2).connect(wob).connect(n.warm).connect(program);

      n.hp = filter("highpass", 10); n.lp = filter("lowpass", 22000); n.low = filter("lowshelf", 110); n.mid = filter("peaking", 1200, .7);
      n.dry = gain(); n.send = gain(); n.pre = ctx.createDelay(.3); n.wet = gain(0);
      n.boost = gain(); n.thin = filter("highpass", 10);
      program.connect(n.boost).connect(n.thin).connect(n.hp); n.hp.connect(n.low).connect(n.mid).connect(n.lp);
      const bus = gain();
      n.lp.connect(n.dry).connect(bus);
      n.sendHp = filter("highpass", 10, .55); n.duck = gain();
      n.lp.connect(n.sendHp).connect(n.pre).connect(n.send);
      n.wet.connect(n.duck).connect(bus);
      n.crowd = gain(0); n.swell = gain(1);
      const crowdLp = gain(.28), far = gain(.22), near = gain(), farLp = filter("lowpass", 18000); n.crowdFar = far; n.crowdNear = near; n.crowdFarLp = farLp; n.crowdIn = crowdLp;
      const gate = this.crowdOut = gain(0), abs = ctx.createWaveShaper(), follow = filter("lowpass", 3), open = ctx.createWaveShaper();
      abs.curve = new Float32Array([1, 0, 1]);
      open.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.max(0, Math.min(1, ((i - 1024) / 1024 - .002) / .01)));
      program.connect(abs).connect(follow).connect(open).connect(gate.gain);
      const dust = gain(0); open.connect(dust.gain);
      n.crackle = gain(0); n.crackle.connect(dust).connect(n.hp);
      const env = filter("lowpass", 7), press = ctx.createWaveShaper(); n.duckBy = gain(0);
      press.curve = Float32Array.from({ length: 2049 }, (_, i) => -Math.max(0, Math.min(1, (i - 1024) / 1024 / .16)));
      abs.connect(env).connect(press).connect(n.duckBy).connect(n.duck.gain);
      crowdLp.connect(n.crowd).connect(n.swell).connect(gate);
      gate.connect(farLp); farLp.connect(near).connect(bus);
      n.crowdGate = gate; farLp.connect(far).connect(n.pre);

      n.pan = ctx.createStereoPanner(); n.spin = gain(0);
      const lfo = ctx.createOscillator(), depthLfo = ctx.createOscillator();
      lfo.frequency.value = depthLfo.frequency.value = 1 / 8;
      depthLfo.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
      lfo.connect(n.spin).connect(n.pan.pan);
      const earSplit = ctx.createChannelSplitter(2), earJoin = ctx.createChannelMerger(2);
      const earL = ctx.createDelay(.01), earR = ctx.createDelay(.01);
      n.late = gain(0); n.early = gain(0); n.behind = gain(0); n.behindVol = gain(0);
      lfo.connect(n.late).connect(earL.delayTime); lfo.connect(n.early).connect(earR.delayTime);
      n.orbitLag = [earL.delayTime, earR.delayTime];
      const back = filter("highshelf", 3000); n.orbit = gain();
      depthLfo.connect(n.behind).connect(back.gain); depthLfo.connect(n.behindVol).connect(n.orbit.gain); n.back = back;
      n.pan.connect(earSplit); earSplit.connect(earL, 0); earSplit.connect(earR, 1);
      earL.connect(earJoin, 0, 0); earR.connect(earJoin, 0, 1); earJoin.connect(back).connect(n.orbit);
      lfo.start(); depthLfo.start();
      n.volume = gain();
      let limit = this.limiter;
      const trim = gain(limit ? 1 : .76);
      if (!limit) {
        limit = ctx.createDynamicsCompressor();
        limit.threshold.value = -4; limit.knee.value = 3; limit.ratio.value = 20; limit.attack.value = .002; limit.release.value = .16;
      }
      bus.connect(n.pan); n.sleep = gain(); n.orbit.connect(n.volume).connect(n.sleep).connect(limit).connect(trim).connect(ctx.destination);
      this.output = trim;

      if (!this.offline) {
        this.meterIn = ctx.createAnalyser(); this.meterOut = ctx.createAnalyser(); this.meterCrowd = ctx.createAnalyser(); this.meterCrowd.fftSize = 2048;
        this.meterIn.fftSize = this.meterOut.fftSize = 2048;
        program.connect(this.meterIn); trim.connect(this.meterOut); this.crowdOut.connect(this.meterCrowd);
        const ears = ctx.createChannelSplitter(2); trim.connect(ears);
        this.meterEars = [0, 1].map((c) => { const a = ctx.createAnalyser(); a.fftSize = 2048; ears.connect(a, c); return a; });
        this.scratch = new Float32Array(2048);
      }
    }

    set(param, v, tc = .04) {
      if (this.at) param.setTargetAtTime(v, this.at, .08);
      else if (this.offline) param.value = v;
      else param.setTargetAtTime(v, this.ctx.currentTime, tc);
    }

    setVenue(v) {
      if (this.venue === v.id) return;
      this.venue = v.id;
      const { ctx, n } = this, old = this.room;
      this.room = null;
      if (v.rt) {
        const conv = ctx.createConvolver(), g = ctx.createGain();
        conv.buffer = impulse(ctx, v);
        n.send.connect(conv).connect(g).connect(n.wet);
        if (this.offline) g.gain.value = 1;
        else { g.gain.value = 0; g.gain.setTargetAtTime(1, ctx.currentTime, .1); }
        this.room = { conv, g };
      }
      if (old) {
        old.g.gain.setTargetAtTime(0, ctx.currentTime, .1);
        setTimeout(() => { n.send.disconnect(old.conv); old.g.disconnect(); }, 900);
      }
    }

    async apply(s, rateComp = 1) {
      const { n } = this, v = E.VENUES.find((x) => x.id === s.env) || E.VENUES[0];
      this.setRatio(Math.pow(2, (s.semis + s.cents / 100) / 12) / rateComp);
      this.set(n.midFull.gain, 1 - s.vocal); this.set(n.midKeep.gain, s.vocal); this.set(n.side.gain, s.width * (1 - .8 * s.spin));
      this.set(n.head.gain, db(-5 * s.bass)); this.set(n.bass.gain, 15 * s.bass); this.set(n.harm.gain, .5 * s.bass);
      this.set(n.sideHp.frequency, geo(10, 140, Math.max(0, Math.min(1, Math.max(s.punch * 3, (s.width - 1) * 5)))));
      this.set(n.punch.gain, 1.8 * s.punch); this.set(n.punchDry.gain, 1 - .15 * s.punch);
      this.set(n.boost.gain, db(s.boost)); this.set(n.thin.frequency, geo(10, 260, s.thin));
      n.eq.forEach((f, i) => this.set(f.gain, s.eq[i]));
      this.set(n.clean.gain, s.lofi > 0 ? 0 : 1); this.set(n.warm.gain, s.lofi > 0 ? .36 : 0);
      this.set(n.lofiHp.frequency, geo(20, 260, s.lofi)); for (const f of [n.lofiLp, n.lofiLp2]) this.set(f.frequency, geo(18000, 1500, s.lofi));
      this.set(n.wob.gain, .003 * s.lofi); this.set(n.crackle.gain, s.lofi * .5);
      if (s.lofi > 0) this.startCrackle();
      this.set(n.even.threshold, -45 * s.even); this.set(n.even.ratio, 1 + 9 * s.even);

      const a = v.rt ? s.amount : 0, d = s.seatY;
      this.setVenue(v);
      this.set(n.hp.frequency, a ? geo(10, v.hp, a) : 10);
      this.set(n.lp.frequency, a ? geo(22000, v.lp * lerp(1.35, .6, d), a) : 22000);
      this.set(n.low.gain, a ? v.low * a : 0); this.set(n.mid.gain, a ? v.mid * a : 0);
      this.set(n.dry.gain, a ? lerp(1, Math.min(1, v.dry * lerp(1.35, .5, d)), a) : 1);
      this.set(n.wet.gain, a ? v.wet * a * lerp(.7, 1.6, d) : 0);
      this.set(n.sendHp.frequency, a && v.lp > 1000 ? 210 : 10);
      this.set(n.duckBy.gain, a ? .3 + .25 * s.punch : 0);
      this.set(n.pre.delayTime, a ? v.pre / 1000 * lerp(1, .25, d) : 0, .1);
      this.set(n.pan.pan, s.spin ? 0 : s.seatX * .45 * a); this.set(n.spin.gain, s.spin * .94);
      for (const p of n.orbitLag) this.set(p, .0004 * s.spin);
      this.set(n.late.gain, .0003 * s.spin); this.set(n.early.gain, -.0003 * s.spin);
      this.set(n.back.gain, -4 * s.spin); this.set(n.behind.gain, 4 * s.spin);
      this.set(n.orbit.gain, 1 - .12 * s.spin); this.set(n.behindVol.gain, .12 * s.spin);
      this.set(n.volume.gain, s.volume);

      this.crowdLevel = s.crowd;
      this.crowdGain = s.crowd ? s.crowd + 3 * s.crowd ** 2 : .22;
      this.set(n.crowd.gain, s.crowd ? this.crowdGain : 0, .15);
      this.crowdKind = s.crowdType; this.react = s.crowdReact;
      this.set(n.crowdFarLp.frequency, geo(18000, 1500, s.crowdFar)); this.set(n.crowdFar.gain, .02 + s.crowdFar); this.set(n.crowdNear.gain, 1.08 - .4 * s.crowdFar);
      if (s.crowd > 0) await this.startCrowd(s.crowdType);
    }

    startCrackle() {
      if (this.vinyl) return;
      const { ctx } = this, sr = ctx.sampleRate, len = Math.floor(sr * 5.4), buf = ctx.createBuffer(2, len, sr), rand = rng(77);
      const pops = Array.from({ length: 75 }, () => ({ at: Math.floor(rand() * (len - 400)), g: .02 + rand() ** 5 * .22, pan: rand() }));
      for (let c = 0; c < 2; c++) {
        const d = new Float32Array(len);
        for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * .004;
        for (const p of pops) for (let i = 0; i < 90; i++) d[p.at + i] += (rand() * 2 - 1) * p.g * (c ? p.pan : 1 - p.pan) * 1.6 * Math.exp(-i / 14);
        buf.copyToChannel(d, c);
      }
      this.vinyl = ctx.createBufferSource(); this.vinyl.buffer = buf; this.vinyl.loop = true;
      this.vinyl.connect(this.n.crackle); this.vinyl.start();
    }

    fresh() {
      const { ctx } = this;
      if (!this.ear) { this.ear = ctx.createAnalyser(); this.ear.fftSize = 32768; this.input.connect(this.ear); this.earBuf = new Float32Array(32768); this.earAt = ctx.currentTime; return null; }
      const n = Math.round((ctx.currentTime - this.earAt) * ctx.sampleRate); this.earAt = ctx.currentTime;
      if (n <= 0 || n > 32768) return null;
      this.ear.getFloatTimeDomainData(this.earBuf); return this.earBuf.slice(32768 - n);
    }
    listen() {
      this.rawMeters[0].getFloatTimeDomainData(this.rawL); this.rawMeters[1].getFloatTimeDomainData(this.rawR);
      const f = E.measure(this.rawL, this.rawR, this.ctx.sampleRate);
      if (f.loud > -55 && !this.comparing) {
        const out = this.level(this.meterOut) ** 2, raw = 10 ** (f.loud / 10);
        this.rawAvg = lerp(this.rawAvg ?? raw, raw, .03); this.outAvg = lerp(this.outAvg ?? out, out, .03);
      }
      return f;
    }
    get match() { return Math.max(.3, Math.min(1.6, Math.sqrt((this.outAvg || 1) / (this.rawAvg || 1)))); }

    async startCrowd(type) {
      if (this.crowdType === type) return;
      this.crowdType = type;
      const { ctx } = this, src = ctx.createBufferSource(), g = ctx.createGain();
      try { src.buffer = await clip(ctx, this.sounds, type + "-bed.ogg"); }
      catch (err) { if (this.crowdType === type) this.crowdType = null; console.warn("Encore: crowd unavailable", err); return; }
      if (this.crowdType !== type) return;
      const old = this.crowd; this.crowd = { src, g };
      src.loop = true; src.connect(g).connect(this.n.crowdIn); src.start();
      if (old) { g.gain.value = 0; g.gain.setTargetAtTime(1, ctx.currentTime, .15); old.g.gain.setTargetAtTime(0, ctx.currentTime, .15); old.src.stop(ctx.currentTime + 1.2); }
      if (this.offline || this.timer) return;
      this.n.swell.gain.value = 0;
      this.slow = this.fast = this.level(this.meterIn);
      this.timer = setInterval(() => this.breathe(), 120);
    }

    level(meter) {
      meter.getFloatTimeDomainData(this.scratch);
      let sum = 0;
      for (let i = 0; i < 2048; i += 2) sum += this.scratch[i] * this.scratch[i];
      return Math.sqrt(sum / 1024);
    }

    reaction(now) {
      this.slow = lerp(this.slow ?? 0, now, .05); this.fast = lerp(this.fast ?? 0, now, .2);
      if (now < .002) return 0;
      const lift = (this.fast / (this.slow + .01) - 1.15) * 2;
      return (lerp(.8, .3, this.react) + Math.max(0, Math.min(1, lift)) * lerp(0, 1.6, this.react)) * Math.max(.3, Math.min(1.3, this.slow / .2));
    }

    breathe() {
      const v = this.reaction(this.level(this.meterIn));
      const cheering = this.roarUntil > this.ctx.currentTime ? 1.5 : 1;
      this.set(this.n.swell.gain, this.crowdLevel ? v * cheering : 0, .5);
    }

    scoreCrowd(buf, from, to, speed) {
      const d = buf.getChannelData(0), hop = Math.floor(.12 * speed * buf.sampleRate), g = this.n.swell.gain;
      g.setValueAtTime(0, 0);
      for (let i = Math.floor(from * buf.sampleRate), t = 0; i + 1024 < to * buf.sampleRate; i += hop, t += .12) {
        let sum = 0;
        for (let k = 0; k < 1024; k++) sum += d[i + k] * d[i + k];
        g.setTargetAtTime(this.reaction(Math.sqrt(sum / 1024)), t, .9);
      }
    }

    async roar() {
      const now = this.ctx.currentTime;
      if (this.roarUntil > now + 6) return;
      this.roarUntil = now + 8;
      try {
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
        src.buffer = await clip(this.ctx, this.sounds, `${this.crowdKind || "concert"}-roar.ogg`);
        g.gain.value = 1.1 * Math.max(.35, Math.min(1.3, this.level(this.meterIn) / .2));
        src.connect(g).connect(this.n.crowdGate); src.start();
      } catch (err) { this.roarUntil = 0; console.warn("Encore: crowd unavailable", err); }
    }
  }

  Object.assign(E, { Engine });
})();

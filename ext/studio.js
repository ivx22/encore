(() => {
  const E = globalThis.Encore, $ = (id) => document.getElementById(id);
  const audio = new Audio(), WORKLET = browser.runtime.getURL("src/pitch.js");
  let ctx, engine, starting, tracks = [], song = null, peaks = null, loop = null, state = { ...E.DEFAULTS };

  async function start() {
    ctx ||= new AudioContext({ latencyHint: "playback" });
    await ctx.resume();
    engine ||= await (starting ||= E.Engine.create(ctx, WORKLET).then((e) => { ctx.createMediaElementSource(audio).connect(e.input); return e; }));
    applied = ""; refresh();
  }
  function tune(s = current()) { audio.preservesPitch = !s.link; audio.defaultPlaybackRate = audio.playbackRate = s.speed; }

  let reading = null;
  function read(l, r, sr) {
    const n = Math.min(l.length, sr * 120), from = (l.length - n) >> 1, mono = new Float32Array(n), t = new E.Tuner(sr);
    for (let i = 0; i < n; i++) mono[i] = (l[from + i] + r[from + i]) / 2;
    for (let i = 0; i < n; i += sr) t.push(mono.subarray(i, i + sr));
    return t.result();
  }
  let plan = null, take = 0, comparing = false, applied = "";
  const held = new Set(), songs = new E.SongMemory(state);
  const snapshot = () => ({ set: state, held: [...held], loop: loop?.set ? loop : null, auto: state.auto ? { take } : null });
  const keep = () => songs.keep(snapshot());
  function at(t, base = state, no = held) {
    if (!base.auto || !plan) return base;
    const auto = plan.patch(t, take, base.intensity); for (const k of no) delete auto[k];
    return { ...base, ...auto };
  }
  const current = () => (comparing ? { ...E.DEFAULTS, volume: engine?.match || 1 } : at(audio.currentTime));
  function refresh() {
    const next = current(), key = JSON.stringify(next);
    if (key === applied) return;
    applied = key; tune(next); if (engine) { engine.comparing = comparing; engine.apply(next); }
    if (!comparing && state.auto) panel.load(next);
  }
  const autobar = E.autoBar({
    auto(on) { held.clear(); take = 0; state = { ...state, auto: on }; keep(); refresh(); panel.load(at(audio.currentTime)); },
    take() { take++; held.clear(); keep(); refresh(); },
    intensity(v) { state = { ...state, intensity: v }; keep(); refresh(); },
    compare(on) { comparing = on; refresh(); }
  });
  $("autorow").append(autobar.el);
  setInterval(() => {
    if (engine && !audio.paused) engine.listen();
    refresh();
    if (panel.tuning) panel.tune(reading, song ? "This song is too short or quiet to read." : "Open a song first.");
    const t = audio.currentTime;
    autobar.update(state.auto, plan && { mood: plan.mood, big: plan.big[Math.floor(t * 10)], trace: [] }, state.intensity);
    $("autonote").textContent = !state.auto ? "" : plan ? plan.note(t, take) : "Listening to the song…";
  }, 100);

  const panel = E.createPanel($("panel"), {
    set(patch, isReset) {
      for (const k of Object.keys(patch)) isReset ? held.delete(k) : held.add(k);
      const was = state.auto;
      state = { ...state, ...patch }; keep(); refresh();
      if (was && !state.auto) panel.load(state);
    },
    resetLoop() { loop = null; keep(); },
    async roar() { await start(); engine.roar(); }
  });

  function add(files) {
    for (const file of files) {
      const track = { file, name: file.name.replace(/\.[^.]+$/, "") };
      const b = E.h("button", { type: "button", textContent: track.name });
      b.addEventListener("click", () => load(track)); track.button = b;
      tracks.push(track); $("tracks").append(b);
    }
    $("tracks").hidden = tracks.length < 2;
    if (files.length) load(tracks[tracks.length - files.length]);
  }

  async function load(track) {
    song = track;
    const was = await songs.open(`file:${track.file.name}:${track.file.size}`);
    if (!was || song !== track) return;
    state = was.set; held.clear(); for (const k of was.held) held.add(k);
    peaks = null; reading = null; loop = was.loop; plan = null; take = was.auto?.take || 0; applied = "";
    $("remember").checked = !!songs.entry; panel.load(state);
    for (const t of tracks) t.button.setAttribute("aria-pressed", t === track);
    $("deck").hidden = false; $("name").textContent = track.name; $("note").textContent = "Reading file…";
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(track.file); tune();
    try {
      const buf = await decode(track, 22050);
      if (song !== track) return;
      const d = buf.getChannelData(0), n = 1200, size = d.length / n;
      peaks = Array.from({ length: n }, (_, i) => {
        let m = 0;
        for (let j = Math.floor(i * size); j < (i + 1) * size; j += 4) m = Math.max(m, Math.abs(d[j]));
        return m;
      });
      reading = read(d, buf.numberOfChannels > 1 ? buf.getChannelData(1) : d, buf.sampleRate);
      plan = E.planSong(d, buf.numberOfChannels > 1 ? buf.getChannelData(1) : d, buf.sampleRate);
      $("note").textContent = "";
    } catch { if (song === track) $("note").textContent = "Your browser can’t read this file. Try MP3, FLAC, WAV, OGG or M4A."; }
  }
  const decode = async (track, sr) => new OfflineAudioContext(2, 1, sr).decodeAudioData(await track.file.arrayBuffer());

  const canvas = $("wave"), g = canvas.getContext("2d");
  function paint() {
    requestAnimationFrame(paint);
    if (engine) document.body.style.setProperty("--level", Math.min(1, engine.level(engine.meterOut) * 3));
    if ($("deck").hidden) return;
    const dur = audio.duration || 0, t = audio.currentTime;
    if (loop?.set && !audio.paused && (t >= loop.b || t < loop.a - .5)) audio.currentTime = loop.a;
    $("time").textContent = `${E.clock(t)} of ${E.clock(dur)}`; $("clear").hidden = !loop?.set;
    const w = canvas.width = canvas.clientWidth * devicePixelRatio, h = canvas.height = canvas.clientHeight * devicePixelRatio;
    if (loop && dur) { g.fillStyle = "#2b4c56"; g.fillRect(loop.a / dur * w, 0, (loop.b - loop.a) / dur * w, h); }
    if (peaks) peaks.forEach((p, i) => {
      g.fillStyle = i / peaks.length < t / dur ? "#ff6b4a" : "#8fb0ae";
      const y = Math.max(1, p * h * .46); g.fillRect(i / peaks.length * w, h / 2 - y, Math.max(1, w / peaks.length * .7), y * 2);
    });
    if (plan && state.auto && dur) { g.fillStyle = "#ff6b4a"; plan.big.forEach((b, i) => { if (b) g.fillRect(i / 10 / dur * w, 0, Math.ceil(w / dur / 10), 4 * devicePixelRatio); }); }
    if (dur) { g.fillStyle = "#d9ebe6"; g.fillRect(t / dur * w, 0, 2 * devicePixelRatio, h); }
  }
  paint();
  let from = null, before = null;
  const spot = (e) => Math.max(0, Math.min(1, e.offsetX / canvas.clientWidth)) * (audio.duration || 0);
  canvas.addEventListener("pointerdown", (e) => { from = spot(e); before = loop; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (from !== null) { const x = spot(e); if (Math.abs(x - from) > .25) loop = { a: Math.min(from, x), b: Math.max(from, x) }; } });
  canvas.addEventListener("pointerup", () => {
    if (from === null) return;
    if (loop && loop !== before) { loop.set = true; audio.currentTime = loop.a; } else { audio.currentTime = from; if (loop && (from < loop.a || from > loop.b)) loop = null; }
    from = null; keep();
  });
  $("clear").onclick = () => { loop = null; keep(); };
  $("remember").onchange = () => { if ($("remember").checked) songs.remember(snapshot()); else songs.forget(); };

  $("play").onclick = async () => { if (!audio.paused) return audio.pause(); await start(); audio.play(); };
  audio.onplay = audio.onpause = () => { $("play").textContent = audio.paused ? "Play" : "Pause"; };
  audio.onended = () => {
    const next = tracks[tracks.indexOf(song) + 1];
    if (next) load(next).then(() => audio.play());
  };
  addEventListener("keydown", (e) => { if (e.code === "Space" && !/INPUT|BUTTON/.test(e.target.tagName) && song) { e.preventDefault(); $("play").click(); } });

  function wav(buf) {
    const n = buf.length, out = new DataView(new ArrayBuffer(44 + n * 4)), l = buf.getChannelData(0), r = buf.getChannelData(1);
    const text = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    text(0, "RIFF"); out.setUint32(4, 36 + n * 4, true); text(8, "WAVEfmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
    out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); text(36, "data"); out.setUint32(40, n * 4, true);
    const q = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    for (let i = 0; i < n; i++) { out.setInt16(44 + i * 4, q(l[i]), true); out.setInt16(46 + i * 4, q(r[i]), true); }
    return new Blob([out], { type: "audio/wav" });
  }
  async function render(track, st, range, no = new Set()) {
    const sr = 44100, buf = await decode(track, sr);
    const a = range ? range.a : 0, b = range ? range.b : buf.duration;
    if (st.auto && !plan) st = { ...st, auto: false };
    const fixed = st; st = at(a, fixed, no);
    const venue = E.VENUES.find((v) => v.id === st.env), tail = venue?.rt ? Math.min(5, venue.rt[1]) : .3;
    const off = new OfflineAudioContext(2, Math.ceil(sr * ((b - a) / st.speed + tail)), sr);
    const eng = await E.Engine.create(off, WORKLET), src = off.createBufferSource();
    await eng.apply(st, st.link ? 1 : st.speed);
    if (fixed.auto) {
      let last = JSON.stringify(st);
      for (let t = .1; t < (b - a) / st.speed; t += .1) {
        const next = at(a + t * st.speed, fixed, no), key = JSON.stringify(next);
        if (key !== last) { last = key; eng.at = t; await eng.apply(next, st.link ? 1 : st.speed); }
      }
      eng.at = 0;
    }
    if (st.crowd > 0) eng.scoreCrowd(buf, a, b, st.speed);
    src.buffer = buf; src.playbackRate.value = st.speed; src.connect(eng.input); src.start(0, a, b - a);
    return off.startRendering();
  }
  $("export").onclick = async () => {
    const track = song; $("export").disabled = true; $("note").textContent = "Rendering your mix…";
    try {
      const url = URL.createObjectURL(wav(await render(track, { ...state, eq: [...state.eq] }, loop?.set ? loop : null, new Set(held))));
      E.h("a", { href: url, download: `${track.name} (Encore).wav` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      $("note").textContent = "Saved to your downloads.";
    } catch (err) { console.error(err); $("note").textContent = "The export failed. Try looping a shorter section."; }
    $("export").disabled = false;
  };

  $("open").onclick = () => $("file").click();
  $("file").onchange = () => { add([...$("file").files]); $("file").value = ""; };
  addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.add("over"); });
  addEventListener("dragleave", () => $("drop").classList.remove("over"));
  addEventListener("drop", (e) => { e.preventDefault(); $("drop").classList.remove("over"); add([...e.dataTransfer.files].filter((f) => /^(audio|video)\//.test(f.type))); });
  E.studio = { render, add, song: () => song, plan: () => plan };
})();

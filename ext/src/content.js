(() => {
  const E = globalThis.Encore;
  const KEY = "site:" + location.hostname;
  const isPrivate = browser.extension.inIncognitoContext;
  const seen = new Set(), hooked = new WeakSet(), blocked = new WeakSet(), tuned = new WeakSet();
  let state = { ...E.DEFAULTS, on: false }, loop = { on: false, a: null, b: null };
  let ctx, engine, starting, problem = "", saveTimer, waiting = false;

  const director = new E.Director(), held = new Set();
  const songs = new E.SongMemory(state), NO_LOOP = { on: false, a: null, b: null };
  let lastSong = null, nextKey;
  const snapshot = () => ({ set: state, held: [...held], loop, auto: state.auto ? director.verdict : null });
  let compareUntil = 0, applied = "";
  function current() {
    if (compareUntil > Date.now()) return { ...E.DEFAULTS, volume: engine?.match || 1 };
    if (!state.auto) return state;
    director.intensity = state.intensity;
    const auto = director.patch;
    for (const k of held) delete auto[k];
    return { ...state, ...auto };
  }
  function refresh() {
    if (!state.on || !engine) return;
    const next = current(), key = JSON.stringify(next);
    if (key === applied) return;
    applied = key; engine.comparing = compareUntil > Date.now();
    engine.apply(next); for (const el of seen) tune(el);
  }
  let heardAt = 0;
  setInterval(() => {
    if (!state.on || !engine) return;
    const now = performance.now(), dt = Math.min(.5, (now - heardAt) / 1000); heardAt = now;
    if (playing().length) { const f = engine.listen(); learn(f); if (state.auto && compareUntil < Date.now()) director.push(f, dt); }
    if (songs.entry && state.auto) { const v = director.verdict, was = songs.entry.auto; if (v && (v.mood !== was?.mood || v.take !== was.take)) songs.keep(snapshot()); }
    refresh();
  }, 100);

  let map = null, mapSaved = 0, planHeard = 0;
  function learn(f) {
    const el = main(), dur = el?.duration, { speed } = current(), one = playing().length === 1;
    const fit = el && one && Number.isFinite(dur) && dur > 30 && dur < 1200 && !el.closest(".ad-showing");
    director.seek(fit && director.plan && map?.fits(dur) ? el.currentTime : null);
    if (!fit || el.seeking || el.muted || el.volume < .02 || speed < .8 || speed > 1.25) return;
    if (!map?.fits(dur)) { map = songs.map?.fits(dur) ? songs.map : new E.SongMap(dur); replan(); }
    map.add(el.currentTime, E.silent(f) ? null : E.intensity(f) - 20 * Math.log10(el.volume));
    if (Date.now() - mapSaved > 2000) { mapSaved = Date.now(); keepMap(); if (map.heard > planHeard + 5) replan(); }
  }
  const keepMap = () => { if (map && !isPrivate) songs.saveMap(map); };
  for (const t of ["pause", "ended"]) document.addEventListener(t, keepMap, true);
  function replan() { planHeard = map?.heard || 0; director.plan = map && songs.entry ? E.planMap(map) : null; }

  const isMedia = (el) => el instanceof HTMLMediaElement;
  const playing = () => [...seen].filter((el) => !el.paused && !el.ended);
  const audible = (el) => !el.paused && !el.ended && !el.muted && el.volume > 0;
  let song = null;
  function main() {
    if (song && (!seen.has(song) || (!song.isConnected && song.paused && !song.currentSrc))) song = null;
    if (song && audible(song)) return song;
    const live = [...seen].filter(audible).sort((a, b) => (b.duration || 0) - (a.duration || 0))[0];
    if (live) return (song = live);
    return song || [...seen].find((el) => el.currentTime > 0 && !el.muted) || [...seen].find((el) => el.currentTime > 0) || [...seen][0];
  }
  const running = (el) => !!el && !el.paused && !el.ended;

  function note(el) {
    if (!isMedia(el)) return;
    if (!seen.has(el)) {
      for (const old of seen) if (!old.isConnected && old.paused) seen.delete(old);
      seen.add(el);
    }
    sync();
  }

  function waitForGesture() {
    problem = "gesture";
    if (waiting) return;
    waiting = true;
    const go = () => { waiting = false; for (const t of ["pointerup", "keydown"]) removeEventListener(t, go, true); sync(); };
    for (const t of ["pointerup", "keydown"]) addEventListener(t, go, true);
  }

  async function ready() {
    if (!ctx) ctx = new AudioContext({ latencyHint: "playback" });
    if (ctx.state !== "running") {
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
      // Hooking media to a suspended context would mute the page, so wait instead.
      if (ctx.state !== "running") { waitForGesture(); return false; }
    }
    if (!engine) engine = await (starting ||= E.Engine.create(ctx, browser.runtime.getURL("src/pitch.js")));
    return true;
  }

  // Cross-origin media without CORS comes out silent, so it needs reloading in CORS mode first.
  async function prepare(el) {
    const src = el.currentSrc;
    if (!src || !/^https?:/.test(src) || new URL(src).origin === location.origin || el.crossOrigin !== null) return true;
    const ok = await new Promise((done) => {
      const yes = (e) => { if (e.relatedTarget === el) end(true); }, no = (e) => { if (e.relatedTarget === el) end(false); };
      const end = (v) => { document.removeEventListener("encore-allowed", yes); document.removeEventListener("encore-refused", no); done(v); };
      document.addEventListener("encore-allowed", yes); document.addEventListener("encore-refused", no);
      setTimeout(() => end(false), 6000);
      document.dispatchEvent(new MouseEvent("encore-check", { relatedTarget: el }));
    });
    if (el.currentSrc !== src) return "changed";
    if (!ok) return false;
    const at = el.currentTime, was = !el.paused;
    el.crossOrigin = "anonymous";
    // Connecting while the reload is still in flight can freeze the player, so wait until it moves, and retry a stalled load.
    for (const patience of [2500, 6000]) {
      el.load(); el.currentTime = at;
      if (was) el.play().catch(() => {});
      for (const end = Date.now() + patience; Date.now() < end;) {
        await new Promise((r) => setTimeout(r, 50));
        if (el.currentSrc !== src) return "changed";
        if (was && !el.paused ? el.readyState > 2 && el.currentTime > at + .05 : el.readyState > 0) return true;
      }
    }
    return true;
  }

  async function hook(el) {
    if (hooked.has(el) || blocked.has(el) || el.srcObject) return;
    hooked.add(el);
    const fit = await prepare(el);
    if (fit === "changed") { hooked.delete(el); setTimeout(() => sync(), 300); return; }
    if (!fit) { hooked.delete(el); blocked.add(el); problem = "blocked"; return; }
    try { ctx.createMediaElementSource(el).connect(engine.input); takeOver(); }
    catch (err) { blocked.add(el); problem = "taken"; console.warn("Encore:", err); }
  }

  // Firefox lets every copy of Encore capture the same player, and a copy left behind by an update never stops:
  // the song would play twice, once with the old settings. Each copy leaves its audio where the next can shut it down.
  function takeOver() {
    const page = window.wrappedJSObject; if (!page) return;
    try { const old = page.encoreAudio; if (old && old !== (ctx.wrappedJSObject || ctx) && old.state !== "closed") old.close(); page.encoreAudio = ctx.wrappedJSObject || ctx; } catch (err) { console.warn("Encore:", err); }
  }

  function tune(el) {
    const { speed, link } = current();
    if (state.on && (speed !== 1 || tuned.has(el))) {
      tuned.add(el);
      el.preservesPitch = !link;
      if (el.playbackRate !== speed) el.playbackRate = speed;
      if (speed === 1) tuned.delete(el);
    } else if (!state.on && tuned.has(el)) {
      tuned.delete(el); el.preservesPitch = true; el.playbackRate = 1;
    }
  }

  async function sync() {
    for (const el of seen) tune(el);
    if (!state.on) { applied = ""; if (engine) engine.apply(E.DEFAULTS); return; }
    if (!playing().length && !engine) return;
    try {
      if (!(await ready()) || !state.on) return;
      problem = "";
      refresh();
      for (const el of playing()) await hook(el);
      if (playing().some((el) => blocked.has(el))) problem ||= "blocked";
    } catch (err) { problem = "error"; console.warn("Encore:", err); }
  }

  document.addEventListener("emptied", (e) => { if (e.target === main()) director.newSong(); }, true);
  for (const type of ["play", "playing", "pause", "loadeddata", "emptied"]) {
    document.addEventListener(type, (e) => note(e.target), true);
  }
  document.addEventListener("encore-media", (e) => {
    const el = e.relatedTarget;
    if (!isMedia(el) || seen.has(el)) return;
    for (const t of ["playing", "pause"]) el.addEventListener(t, () => sync());
    note(el);
  });

  setInterval(() => {
    if (!loop.on || loop.a === null || loop.b === null) return;
    const el = main();
    if (el && !el.paused && (el.currentTime >= loop.b || el.currentTime < loop.a - 1)) el.currentTime = loop.a;
  }, 40);

  async function checkSong() {
    const el = main(), meta = navigator.mediaSession?.metadata;
    const key = el ? E.songKey(location, meta, el.currentSrc, lastSong) : null;
    if (key === songs.key) { nextKey = undefined; if (key) lastSong = { key, title: meta?.title?.trim() }; return; }
    if (key !== nextKey) { nextKey = key; return; }
    nextKey = undefined;
    keepMap();
    const first = songs.key === null, now = await songs.open(key);
    if (!now) return;
    if (!first || songs.entry) { map = songs.map; replan(); }
    if (first && !songs.entry) return;
    state = now.set; held.clear(); for (const k of now.held) held.add(k);
    loop = now.loop || NO_LOOP; director.prefer = now.auto; director.newSong();
    sync();
  }

  let tuner = null, tunerFor = "", tuneAsked = 0, tuneAt = 0, reading = null;
  setInterval(() => {
    if (Date.now() - tuneAsked > 3000 || !engine || !playing().length || compareUntil > Date.now()) return;
    const { speed, link } = current(), id = [songs.key, speed, link].join();
    if (id !== tunerFor) { tunerFor = id; tuner = new E.Tuner(ctx.sampleRate); reading = null; engine.fresh(); return; }
    const x = engine.fresh(); if (!x) return;
    tuner.push(x);
    if (tuner.heard - tuneAt > 1.5 || tuner.heard < tuneAt) { tuneAt = tuner.heard; const r = tuner.result(); reading = r && E.original(r, speed, link); }
  }, 150);

  let sleep = null;
  try { const s = JSON.parse(sessionStorage.getItem("encore-sleep")); if (s?.song || s?.at > Date.now()) sleep = s; } catch {}
  function setSleep(next) {
    sleep = next; fade(1);
    try { if (next) sessionStorage.setItem("encore-sleep", JSON.stringify(next)); else sessionStorage.removeItem("encore-sleep"); } catch {}
  }
  const quiet = new Map();
  function fade(v) {
    if (engine) engine.n.sleep.gain.setTargetAtTime(v, ctx.currentTime, .15);
    for (const el of playing()) if (!hooked.has(el)) { if (v < 1 && !quiet.has(el)) quiet.set(el, el.volume); if (quiet.has(el)) el.volume = quiet.get(el) * v; }
    if (v === 1) { for (const [el, was] of quiet) el.volume = was; quiet.clear(); }
  }
  function sleepLeft() {
    if (!sleep) return null;
    if (!sleep.song) return (sleep.at - Date.now()) / 1000;
    const el = main(); return el && Number.isFinite(el.duration) ? (el.duration - el.currentTime) / (el.playbackRate || 1) : null;
  }
  setInterval(() => {
    const left = sleepLeft(); if (left === null) return;
    const span = sleep.song ? 12 : Math.min(60, sleep.of / 2);
    if (left > (sleep.song ? .4 : 0)) { if (left < span) fade((left / span) ** 1.5); return; }
    for (const el of playing()) el.pause();
    sleep = null; try { sessionStorage.removeItem("encore-sleep"); } catch {}
    setTimeout(() => fade(1), 1500);
  }, 200);

  let toastBox, toastTimer;
  function toast(text) {
    const root = document.fullscreenElement || document.documentElement;
    if (!toastBox) {
      toastBox = document.createElement("encore-toast"); toastBox.setAttribute("popover", "manual"); toastBox.setAttribute("role", "status");
      css(toastBox, { all: "initial", position: "fixed", inset: "auto auto 40px 50%", transform: "translateX(-50%)", margin: "0", padding: "9px 16px", border: "0", "border-radius": "8px", background: "#10242b", color: "#d9ebe6", font: "600 15px/1.3 system-ui, sans-serif", "box-shadow": "0 0 0 1px #2b4c56, 0 8px 28px rgba(0,0,0,.45)", "pointer-events": "none" });
      toastBox.attachShadow({ mode: "closed" }).append(document.createElement("slot"));
    }
    toastBox.textContent = text; if (toastBox.parentNode !== root) root.append(toastBox);
    toastBox.hidePopover(); toastBox.showPopover();
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.remove(), 1600);
  }
  function command(name) {
    const el = main(); if (!el) return;
    const set = (patch) => change({ ...patch, on: true });
    if (name === "power") { change({ on: !state.on }); toast(state.on ? "Encore on" : "Encore off"); }
    else if (name === "play") toggle();
    else if (name === "loop") {
      const t = el.currentTime;
      if (loop.on) { loop = NO_LOOP; toast("Loop cleared"); }
      else if (loop.a !== null && t > loop.a + .1) { loop = { ...loop, b: t, on: true }; toast(`Looping ${E.clock(loop.a)} to ${E.clock(t)}`); }
      else { loop = { on: false, a: t, b: null }; toast(`Loop starts at ${E.clock(t)}. Press again to set the end.`); }
      if (songs.entry) songs.keep(snapshot());
    } else if (name === "mode") {
      const at = E.MODES.findIndex((m) => E.modeOn(m, current())), next = E.MODES[at + 1];
      const off = at < 0 ? {} : Object.fromEntries(Object.keys(E.MODES[at].set).map((k) => [k, E.DEFAULTS[k]]));
      set({ ...off, ...next?.set }); toast(next ? next.name : "No mode");
    } else {
      const semis = Math.max(-12, Math.min(12, state.semis + (name === "higher" ? 1 : -1)));
      set({ semis }); toast(semis ? `Pitch ${semis > 0 ? "+" : "−"}${Math.abs(semis)}` : "Original pitch");
    }
  }

  const me = Math.random().toString(36).slice(2);
  function rank() { const el = main(); return !el ? 3 : audible(el) || el === song ? 0 : el.muted ? 2 : 1; }
  let refused = false;
  function toggle() {
    const el = main(); if (!el) return;
    if (running(el)) return el.pause();
    refused = false; song = el;
    el.play().catch((err) => { refused = err.name === "NotAllowedError"; });
  }

  function status() {
    const el = main();
    return {
      id: me, rank: rank(), found: !!el, playing: running(el), problem: refused && !running(el) ? "refused" : problem, state: { ...state, ...(state.auto ? { ...current(), on: state.on, auto: true } : {}) }, loop,
      auto: state.auto ? { note: director.note, big: director.open, mood: director.mood, trace: director.trace.slice(-160), stats: director.stats } : null,
      song: songs.key && !isPrivate ? { saved: !!songs.entry, learned: songs.entry && map ? Math.min(1, map.heard / map.dur) : null, ahead: director.planned !== null } : null,
      tune: reading, sleep: sleep ? { left: sleepLeft(), song: !!sleep.song } : null,
      time: el?.currentTime || 0, duration: Number.isFinite(el?.duration) ? el.duration : 0,
      hooked: !!el && hooked.has(el), pitchMode: engine?.pitchMode, pitchError: engine?.pitchError,
      level: engine && ctx.state === "running" ? engine.level(engine.meterOut) : 0,
      ears: engine && ctx.state === "running" ? engine.meterEars.map((m) => engine.level(m)) : [0, 0],
      crowdLevel: engine && ctx.state === "running" ? engine.level(engine.meterCrowd) : 0
    };
  }

  const FLOAT = "float:" + location.hostname;
  let box = null, place = { open: false, min: false, x: null, y: 80 }, size = { width: 390, height: 560 }, placeTimer;
  function css(el, props) { for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v, "important"); }
  function layout() {
    if (!box) return;
    const w = size.width, h = Math.min(size.height, innerHeight - 16);
    const x = Math.max(8, Math.min(place.x ?? Infinity, document.documentElement.clientWidth - w - 8)), y = Math.max(8, Math.min(place.y, innerHeight - h - 8));
    css(box.host, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
    box.rect = { x, y, w, h };
  }
  function remember() {
    clearTimeout(placeTimer);
    if (!isPrivate) placeTimer = setTimeout(() => browser.storage.local.set({ [FLOAT]: place }), 300);
  }
  function raise() { if (box) { box.host.hidePopover(); box.host.showPopover(); } }
  function openFloat() {
    if (box) return raise();
    const host = document.createElement("encore-float"), frame = document.createElement("iframe");
    css(host, { all: "initial", position: "fixed", inset: "auto", margin: "0", padding: "0", border: "0", display: "block", overflow: "hidden", "border-radius": "10px", background: "#10242b", "box-shadow": "0 0 0 1px #2b4c56, 0 12px 40px rgba(0,0,0,.5)" });
    css(frame, { display: "block", width: "100%", height: "100%", border: "0" });
    frame.title = "Encore controls";
    frame.src = browser.runtime.getURL("popup.html") + "?float=" + (place.min ? "min" : "full");
    host.setAttribute("popover", "manual");
    host.attachShadow({ mode: "closed" }).append(frame);
    document.documentElement.append(host);
    box = { host, frame };
    layout(); host.showPopover();
  }
  if (window === top) {
    addEventListener("message", (e) => {
      if (!box || e.source !== box.frame.contentWindow || !e.data?.encore) return;
      const m = e.data;
      if (m.close) { box.host.remove(); box = null; place.open = false; return remember(); }
      if (typeof m.min === "boolean") { place.min = m.min; remember(); }
      if (m.height > 0) size = { width: +m.width, height: +m.height };
      if (m.dx || m.dy) { place.x = box.rect.x + +m.dx; place.y = box.rect.y + +m.dy; remember(); }
      layout();
    });
    addEventListener("resize", layout);
    document.addEventListener("fullscreenchange", () => { raise(); layout(); });
    browser.storage.local.get(FLOAT).then((saved) => {
      for (const old of document.querySelectorAll("encore-float")) old.remove();
      place = { ...place, ...saved[FLOAT] };
      const go = () => { if (place.open) openFloat(); };
      if (document.readyState === "loading") addEventListener("DOMContentLoaded", go); else go();
    });
  }

  function change(patch, reset) {
    const { auto, on, ...rest } = patch;
    if (auto === true) { held.clear(); director.newSong(); }
    for (const k of Object.keys(rest)) reset ? held.delete(k) : held.add(k);
    state = { ...state, ...patch };
    songs.keep(snapshot());
    sync();
    clearTimeout(saveTimer);
    if (!isPrivate && (seen.size || window === top)) saveTimer = setTimeout(saveSite, 300);
  }
  const saveSite = () => browser.storage.local.set({ [KEY]: songs.base.set });
  browser.runtime.onMessage.addListener((msg) => {
    if (msg.type === "float") {
      if (window !== top) return;
      if (!msg.query) { place.open = true; openFloat(); remember(); }
      return Promise.resolve({ ...place, rect: box?.rect });
    }
    if (msg.to && msg.to !== me) return;
    if (msg.tune) tuneAsked = Date.now();
    if (msg.type === "set") change(msg.patch, msg.reset);
    else if (msg.type === "command") { if (!seen.size) return; command(msg.command); }
    else if (msg.type === "sleep") setSleep(msg.song ? { song: true } : msg.minutes ? { at: Date.now() + msg.minutes * 60000, of: msg.minutes * 60 } : null);
    else if (msg.type === "loop") { loop = { ...loop, ...msg.patch }; if (songs.entry) songs.keep(snapshot()); }
    else if (msg.type === "remember") { if (songs.key && !isPrivate) { if (msg.on) { songs.remember(snapshot()); saveSite(); keepMap(); } else songs.forget(); replan(); } }
    else if (msg.type === "seek") { const el = main(); if (el) el.currentTime = Math.max(0, msg.time); }
    else if (msg.type === "toggle") toggle();
    else if (msg.type === "take") { held.clear(); director.another(); refresh(); if (songs.entry) songs.keep(snapshot()); }
    else if (msg.type === "compare") { compareUntil = msg.on ? Date.now() + 1200 : 0; refresh(); }
    else if (msg.type === "roar") engine?.roar();
    if (seen.size) { const wait = rank() * 40; return wait ? new Promise((r) => setTimeout(() => r(status()), wait)) : Promise.resolve(status()); }
    if (window === top) return new Promise((r) => setTimeout(() => r(status()), 160));
  });

  browser.storage.local.get(KEY).then((saved) => {
    if (saved[KEY]) state = { ...state, ...saved[KEY] };
    songs.base = songs.start = { set: state, held: [] };
    setInterval(checkSong, 300);
    const scan = () => { for (const el of document.querySelectorAll("audio, video")) note(el); };
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", scan); else scan();
  });
})();

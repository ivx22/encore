(async () => {
  const E = globalThis.Encore, $ = (id) => document.getElementById(id);
  const query = new URLSearchParams(location.search), floating = query.has("float");
  const forced = +query.get("tab");
  const tabId = forced || floating || (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  const send = (msg) => (floating ? browser.runtime.sendMessage({ relay: msg }) : browser.tabs.sendMessage(tabId, msg)).catch(() => null);
  let on = false, last = null, edited = 0;

  function resetLoop() { return act({ type: "loop", patch: { a: null, b: null, on: false } }); }
  const panel = E.createPanel($("panel"), {
    set(patch, isReset) {
      edited = Date.now();
      if (patch.auto === false) autobar.update(false);
      if (isReset) return send({ type: "set", patch, reset: true });
      on = $("power").checked = true; send({ type: "set", patch: { ...patch, on } });
    },
    resetLoop,
    roar() { edited = Date.now(); on = $("power").checked = true; send({ type: "set", patch: { on } }).then(() => send({ type: "roar" })); }
  });
  const autobar = E.autoBar({
    auto(want) { edited = 0; if (want) on = $("power").checked = true; send({ type: "set", patch: want ? { auto: true, on: true } : { auto: false } }); },
    take() { edited = 0; send({ type: "take" }); },
    intensity(v) { send({ type: "set", patch: { intensity: v } }); },
    compare(want) { send({ type: "compare", on: want }); }
  });
  $("autorow").append(autobar.el);
  $("remember").addEventListener("change", () => { edited = Date.now(); act({ type: "remember", on: $("remember").checked }); });
  $("power").addEventListener("change", () => { edited = Date.now(); on = $("power").checked; send({ type: "set", patch: { on } }); });
  $("studio").addEventListener("click", (e) => { e.preventDefault(); if (floating) return browser.runtime.sendMessage({ studio: true }); browser.tabs.create({ url: "studio.html" }); window.close(); });
  if (floating) {
    const tell = (msg) => parent.postMessage({ encore: true, ...msg }, "*");
    const setMin = (min) => {
      document.body.classList.toggle("min", min);
      $("min").textContent = min ? "▢" : "–"; $("min").title = min ? "Show all controls" : "Minimise";
      $("min").setAttribute("aria-label", $("min").title);
    };
    document.body.classList.add("floating"); $("float").hidden = true; $("min").hidden = $("close").hidden = false;
    setMin(query.get("float") === "min");
    $("min").onclick = () => { const min = !document.body.classList.contains("min"); setMin(min); tell({ min }); };
    $("close").onclick = () => tell({ close: true });
    const size = () => tell({ width: document.body.classList.contains("min") ? 400 : 390, height: document.body.offsetHeight });
    new ResizeObserver(size).observe(document.body);
    let from = null;
    $("top").addEventListener("pointerdown", (e) => { if (e.button || e.target.closest("button, input, a, nav")) return; from = [e.screenX, e.screenY]; $("top").setPointerCapture(e.pointerId); });
    $("top").addEventListener("pointermove", (e) => { if (!from) return; tell({ dx: e.screenX - from[0], dy: e.screenY - from[1] }); from = [e.screenX, e.screenY]; });
    for (const t of ["pointerup", "pointercancel"]) $("top").addEventListener(t, () => { from = null; });
  } else $("float").onclick = async () => { await send({ type: "float" }); window.close(); };

  const tabs = { venue: "Venue", modes: "Modes", pitch: "Pitch", tone: "Tone", loop: "Loop", sleep: "Sleep" }, nav = document.querySelector("nav");
  const show = (id) => {
    for (const k of Object.keys(tabs)) $(k).hidden = k !== id;
    for (const b of nav.children) b.setAttribute("aria-selected", b.dataset.id === id);
  };
  for (const [id, label] of Object.entries(tabs)) {
    const b = E.h("button", { type: "button", role: "tab", textContent: label }); b.dataset.id = id;
    b.addEventListener("click", () => { show(id); browser.storage.local.set({ page: id }); }); nav.append(b);
  }
  const { page } = await browser.storage.local.get("page");
  show(tabs[page] ? page : "venue");

  const PROBLEMS = {
    refused: "Your browser needs one click on the page itself before it can play.",
    gesture: "Click anywhere on the page to let Encore start.",
    blocked: "This site’s player doesn’t allow audio effects. Speed still works.",
    taken: "Reload this page to connect Encore to its player.",
    error: "Something went wrong here. Reload the page and try again."
  };
  let shown = "", sought = 0, seekTimer;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  $("seek").addEventListener("input", () => {
    sought = Date.now(); $("time").textContent = `${mmss(+$("seek").value)} / ${mmss(+$("seek").max)}`;
    clearTimeout(seekTimer); seekTimer = setTimeout(() => act({ type: "seek", time: +$("seek").value }), 60);
  });
  function render(st) {
    last = st;
    if (!st) { $("play").firstChild.firstChild.setAttribute("d", "M8 5l11 7-11 7z"); $("status").textContent = "Encore can’t run on this page. If you just installed it, reload the tab."; return; }
    $("status").textContent = !st.found ? "Play something on this page to begin."
      : st.problem === "refused" ? PROBLEMS.refused
      : !on ? "Off for this site. Pick anything below to turn it on."
      : PROBLEMS[st.problem] || (st.auto ? st.auto.note : st.playing ? "Live on this tab." : "Ready. Press play.");
    if (Date.now() - edited > 800) autobar.update(on && st.state.auto, st.auto, st.state.intensity);
    document.body.style.setProperty("--level", Math.min(1, st.level * 3));
    $("remember").disabled = !st.song; $("remember").checked = !!st.song?.saved;
    const known = st.song?.learned;
    $("learned").textContent = known == null || !st.state.auto ? "" : known > .9 ? "Learned" : `Learning, ${Math.round(known * 100)}% heard`;
    if (Date.now() - edited > 800) {
      on = $("power").checked = st.state.on;
      if (JSON.stringify(st.state) !== shown) { shown = JSON.stringify(st.state); panel.load(st.state); }
    } else shown = "";
    $("play").firstChild.firstChild.setAttribute("d", st.playing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5l11 7-11 7z");
    $("play").setAttribute("aria-label", st.playing ? "Pause" : "Play");
    const seek = $("seek");
    seek.disabled = !st.duration; seek.max = st.duration || 1;
    if (Date.now() - sought > 600) { seek.value = st.time; $("time").textContent = `${mmss(st.time)} / ${mmss(st.duration)}`; }
    renderSleep(st.sleep);
    if (panel.tuning) panel.tune(st.tune, !on ? "Turn Encore on to read this song." : st.playing ? undefined : "Play the song to read it.");
    const { a, b, on: looping } = st.loop;
    loopReset.page.disabled = a === null;
    $("looptext").textContent = looping ? `Looping ${E.clock(a)} to ${E.clock(b)}.` : a !== null ? `Starts at ${E.clock(a)}. Now set the end.` : "Set a start and an end while the song plays.";
  }
  const naps = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"], [90, "1½ hours"]].map(([minutes, label]) => [label, { minutes }]).concat([["End of this song", { song: true }]]);
  for (const [label, how] of naps) { const b = E.h("button", { type: "button", textContent: label }); b.onclick = () => act({ type: "sleep", ...how }); $("sleepchips").append(b); }
  $("sleepform").onsubmit = (e) => {
    e.preventDefault(); const minutes = $("sleepmin").valueAsNumber; $("sleepmin").blur();
    browser.storage.local.set({ nap: minutes }); act({ type: "sleep", minutes });
  };
  browser.storage.local.get("nap").then(({ nap }) => { if (nap) $("sleepmin").value = nap; });
  $("sleepoff").onclick = () => act({ type: "sleep" });
  function renderSleep(s) {
    [...nav.children].find((b) => b.dataset.id === "sleep").classList.toggle("armed", !!s); $("sleepoff").hidden = !s;
    $("sleeptext").textContent = !s ? "Music fades out gently, then pauses." : s.song ? "Stops at the end of this song." : `Stops in ${s.left >= 3600 ? `${Math.floor(s.left / 3600)}:${mmss(s.left % 3600).padStart(5, "0")}` : mmss(Math.max(0, s.left))}, fading out over the last minute.`;
  }
  const symbols = /Mac/.test(navigator.platform) ? { Alt: "⌥", Shift: "⇧", Ctrl: "⌘", Command: "⌘", MacCtrl: "⌃" } : null;
  const pretty = (s) => { const parts = s.split("+").map((k) => ({ Comma: ",", Period: "." }[k] || symbols?.[k] || k)); return parts.join(symbols ? " " : "+"); };
  $("keys").onclick = async () => {
    const open = $("keylist").hidden; $("keylist").hidden = !open; $("keys").setAttribute("aria-expanded", open);
    if (open) $("keylist").firstChild.replaceChildren(...((await browser.runtime.sendMessage({ shortcuts: true })) || []).map((c) => E.h("div", {}, E.h("dt", { textContent: c.description }), E.h("dd", { textContent: c.shortcut ? pretty(c.shortcut) : "Not set" }))));
  };
  $("editkeys").onclick = () => browser.runtime.sendMessage({ editShortcuts: true });

  let asked = 0, showed = 0;
  async function ask(msg) { const n = ++asked, st = await send(msg); if (n > showed) { showed = n; render(st); } }
  const act = (msg) => ask(last?.id && /toggle|seek|loop|remember/.test(msg.type) ? { ...msg, to: last.id } : msg);
  $("back").onclick = () => act({ type: "seek", time: (last?.time || 0) - 5 });
  $("fwd").onclick = () => act({ type: "seek", time: (last?.time || 0) + 5 });
  $("play").onclick = () => act({ type: "toggle" });
  $("a").onclick = () => act({ type: "loop", patch: { a: last?.time || 0, b: null, on: false } });
  $("b").onclick = () => { const a = last?.loop.a; if (a !== null && last?.time > a + .1) act({ type: "loop", patch: { b: last.time, on: true } }); };
  const loopReset = E.resetBar("loop", resetLoop, () => document.querySelector("#venue .resetall").click());
  $("loop").append(loopReset.bar);

  const first = await send({ type: "status" });
  if (first) { on = $("power").checked = first.state.on; panel.load(first.state); }
  render(first);
  setInterval(() => ask({ type: "status", tune: panel.tuning }), 200);
})();

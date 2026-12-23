(() => {
  const E = globalThis.Encore, NS = "http://www.w3.org/2000/svg";
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in el && k !== "list" ? (el[k] = v) : el.setAttribute(k, v);
    el.append(...kids.flat());
    return el;
  }
  function s(tag, attrs = {}, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
  }
  const { clock } = E;

  const PLANS = {
    none: ["M20 84H340"],
    stadium: ["M120 14C40 20 14 50 14 86s50 72 166 72 166-36 166-72-26-66-106-72", "M126 32C66 36 42 56 42 84s40 54 138 54 138-26 138-54-24-48-84-52", "M130 48C88 52 70 64 70 84s30 36 110 36 110-16 110-36-18-32-60-36", "M34 128l22-14M326 128l-22-14M98 153l12-20M262 153l-12-20M180 158v-20"],
    arena: ["M110 12H60Q24 12 24 48v72q0 36 36 36h240q36 0 36-36V48q0-36-36-36h-50", "M114 32H74Q48 32 48 58v52q0 26 26 26h212q26 0 26-26V58q0-26-26-26h-40", "M36 140l20-14M324 140l-20-14M120 156v-20M240 156v-20"],
    festival: ["M70 40L20 158M290 40l50 118", "M112 76h16v14h-16zM232 76h16v14h-16zM112 122h16v14h-16zM232 122h16v14h-16z", "M172 100h16v12h-16z"],
    club: ["M70 10h220v148H70z", "M70 60h26v70H70M262 40h28M262 70h28", "M130 60h100v64H130z"],
    underground: ["M50 10h260v148H50z", "M98 50h12v12H98zM250 50h12v12h-12zM98 104h12v12H98zM250 104h12v12h-12zM174 78h12v12h-12z", "M50 134l24 24M310 134l-24 24"],
    tunnel: ["M130 10L30 160M230 10l100 150", "M118 28h124M104 50h152M88 74h184M68 102h224M48 134h264"],
    hall: ["M120 10L50 60v98h260V60L240 10", "M96 72q84 34 168 0M84 94q96 36 192 0M74 116q106 38 212 0M66 138q114 38 228 0"],
    cathedral: ["M140 10q40-12 80 0v40h70v40h-70v68h-80V90H70V50h70z", "M152 100v50M208 100v50M152 100h56M152 118h56M152 136h56"],
    nextdoor: ["M60 10h240v64H60z", "M60 82h240v76H60z", "M60 78h240", "M80 130h40v20H80z"],
    car: ["M130 8q50-10 100 0 22 60 22 90 0 40-14 58H122q-14-18-14-58 0-30 22-90z", "M130 44q50-14 100 0M132 70h36v26h-36zM192 70h36v26h-36zM132 114h96v26h-96z"],
    room: ["M90 10h180v148H90z", "M90 100h30v58M240 10v34h30M200 158v-26h40v26"],
    water: ["M30 40q20-14 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0", "M30 74q20-12 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0M30 108q20-10 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0M30 142q20-8 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0"]
  };

  function resetBar(name, onPage, onAll, ...before) {
    const page = h("button", { type: "button", className: "plain resetpage", textContent: `Reset ${name}` });
    const all = h("button", { type: "button", className: "plain resetall", textContent: "Reset all" });
    page.addEventListener("click", onPage); all.addEventListener("click", onAll);
    return { page, bar: h("div", { className: "resets" }, ...before, page, all) };
  }

  function autoBar(host) {
    const star = "M12 2c.9 5.6 3.4 8.1 9 9-5.6.9-8.1 3.4-9 9-.9-5.6-3.4-8.1-9-9 5.6-.9 8.1-3.4 9-9z";
    const sparkle = s("svg", { viewBox: "0 0 34 24", class: "sparkle", "aria-hidden": "true" },
      s("path", { d: star }), s("g", { transform: "translate(20 0) scale(.5)" }, s("path", { d: star })), s("g", { transform: "translate(19 12) scale(.42)" }, s("path", { d: star })));
    const auto = h("button", { type: "button", className: "auto", title: "Let Encore shape the sound to the song. Picking a venue yourself turns this off." }, sparkle, "Auto");
    const take = h("button", { type: "button", className: "plain take", textContent: "Another take", title: "Try a different treatment for this song" });
    const hold = h("button", { type: "button", className: "plain compare", textContent: "Hold for original", title: "Hold to hear the song without Encore, at the same loudness" });
    const strip = h("canvas", { className: "strip", width: 320, height: 40, "aria-hidden": "true" }), g = strip.getContext("2d");
    let on = false, timer;
    auto.addEventListener("click", () => { on = !on; auto.setAttribute("aria-pressed", on); host.auto(on); });
    take.addEventListener("click", () => host.take());
    const release = () => { if (!timer) return; clearInterval(timer); timer = null; hold.classList.remove("held"); host.compare(false); };
    const press = () => { if (timer) return; host.compare(true); timer = setInterval(() => host.compare(true), 400); hold.classList.add("held"); };
    hold.addEventListener("pointerdown", (e) => { if (!e.button) { hold.setPointerCapture(e.pointerId); press(); } });
    hold.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); press(); } });
    for (const t of ["pointerup", "pointercancel", "keyup", "blur"]) hold.addEventListener(t, release);
    const force = h("input", { type: "range", min: 0, max: 1, step: .05, "aria-label": "Intensity" }), word = h("output");
    const name = (v) => (word.textContent = v < .34 ? "Subtle" : v < .7 ? "Live" : "Insane");
    let moved = 0;
    force.addEventListener("input", () => { moved = Date.now(); name(+force.value); force.setAttribute("aria-valuetext", word.textContent); host.intensity(+force.value); });
    const power = h("label", { className: "force" }, h("span", { textContent: "Intensity" }), force, word);
    const el = h("div", {}, h("div", { className: "autobar" }, auto, take, strip, hold), power);
    return { el, update(isOn, info, intensity = .5) {
      power.hidden = !isOn; if (Date.now() - moved > 800) { force.value = intensity; name(intensity); }
      on = isOn; auto.setAttribute("aria-pressed", on); take.hidden = !on; take.disabled = !info?.mood;
      el.classList.toggle("big", !!(on && info?.big));
      g.clearRect(0, 0, 320, 40);
      (on && info?.trace || []).forEach(([z, big], i, all) => {
        const y = Math.max(2, Math.min(38, 14 + z * 9)); g.fillStyle = big ? "#ff6b4a" : "#8fb0ae"; g.fillRect(320 - (all.length - i) * 2, 40 - y, 1.4, y);
      });
    } };
  }

  function createPanel(root, host) {
    let state = { ...E.DEFAULTS };
    const watchers = [];
    const push = (patch) => { state = { ...state, ...patch }; host.set(patch); draw(); };
    const reset = (keys) => {
      const patch = Object.fromEntries(keys.map((k) => [k, E.DEFAULTS[k]]));
      state = { ...state, ...patch }; host.set(patch, true); draw();
    };
    const resetAll = () => { reset(Object.keys(E.DEFAULTS)); host.resetLoop(); };
    const resets = (name, keys, ...before) => {
      const { page, bar } = resetBar(name, () => reset(keys()), resetAll, ...before);
      watchers.push(() => { page.disabled = keys().every((k) => String(state[k]) === String(E.DEFAULTS[k])); });
      return bar;
    };
    const draw = () => { for (const w of watchers) w(); };

    function slider(label, key, min, max, step, fmt, opts = {}) {
      const get = opts.get || (() => state[key]), put = opts.put || ((v) => push({ [key]: v }));
      const input = h("input", { type: "range", min, max, step, "aria-label": label, title: "Double-click to reset" });
      const out = h("output");
      input.addEventListener("input", () => put(+input.value));
      input.addEventListener("dblclick", () => put(opts.zero ?? E.DEFAULTS[key]));
      const nudge = (dir, text, verb) => {
        const b = h("button", { type: "button", className: "nudge", textContent: text, "aria-label": `${verb} ${label}` });
        let timer;
        const stop = () => clearTimeout(timer);
        const go = () => put(Math.max(min, Math.min(max, +((Math.round(get() / step) + dir) * step).toFixed(2))));
        const repeat = () => { go(); if (!b.disabled) timer = setTimeout(repeat, 70); };
        b.addEventListener("pointerdown", (e) => { if (e.button) return; stop(); go(); timer = setTimeout(repeat, 400); });
        for (const t of ["pointerup", "pointerleave", "pointercancel", "blur"]) b.addEventListener(t, stop);
        b.addEventListener("click", (e) => { if (!e.detail) go(); });
        watchers.push(() => { b.disabled = dir < 0 ? get() <= min : get() >= max; if (b.disabled) stop(); });
        return b;
      };
      const less = nudge(-1, "−", "Decrease"), more = nudge(1, "+", "Increase");
      watchers.push(() => {
        const v = get();
        if (+input.value !== v) input.value = v;
        input.style.setProperty("--fill", `${(v - min) / (max - min) * 100}%`);
        input.setAttribute("aria-valuetext", out.textContent = fmt(v));
      });
      return h("div", { className: "row" }, h("span", { textContent: label }), less, input, more, out);
    }
    const pct = (v) => `${Math.round(v * 100)}%`;
    const signed = (v) => (v > 0 ? "+" : "") + v;

    const lines = s("g", { class: "plan" }), sound = s("g", { class: "sound" });
    for (const r of [26, 52, 78, 104]) sound.append(s("path", { d: `M${180 - r} 22a${r} ${r} 0 0 0 ${2 * r} 0` }));
    const seat = s("g", { class: "seat" }, s("circle", { r: 15, class: "halo" }), s("circle", { r: 6.5 }));
    const map = s("svg", { viewBox: "0 0 360 168", role: "application", "data-tip": "Drag to move", tabindex: 0, "aria-label": "Your seat. Arrow keys move closer to or further from the stage." },
      sound, lines, s("rect", { x: 146, y: 6, width: 68, height: 16, rx: 2, class: "stage" }), s("text", { x: 180, y: 17.5, class: "stagetext" }, "STAGE"), seat);
    const caption = h("p", { className: "caption" }), tip = h("p", { className: "caption tip" });
    const seatTo = (x, y) => push({ seatX: Math.round(Math.max(-1, Math.min(1, x)) * 100) / 100, seatY: Math.round(Math.max(0, Math.min(1, y)) * 100) / 100 });
    const drag = (e) => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
      seatTo((p.x - 180) / 140, (p.y - 38) / 112);
    };
    map.addEventListener("pointerdown", (e) => { if (state.env === "none") return; map.setPointerCapture(e.pointerId); drag(e); });
    map.addEventListener("pointermove", (e) => { if (map.hasPointerCapture(e.pointerId)) drag(e); });
    map.addEventListener("keydown", (e) => {
      const m = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[e.key];
      if (m && state.env !== "none") { e.preventDefault(); seatTo(state.seatX + m[0], state.seatY + m[1]); }
    });
    let plan;
    watchers.push(() => {
      const v = E.VENUES.find((x) => x.id === state.env) || E.VENUES[0];
      if (plan !== v.id) { plan = v.id; lines.replaceChildren(...PLANS[v.plan].map((d) => s("path", { d }))); }
      map.classList.toggle("empty", v.id === "none");
      seat.setAttribute("transform", `translate(${180 + state.seatX * 140} ${38 + state.seatY * 112})`);
      const depth = state.seatY < .2 ? "up against the stage" : state.seatY < .5 ? "in the thick of it" : state.seatY < .8 ? "towards the back" : "last row";
      caption.textContent = v.id === "none" ? "Pick a venue to put the song in a room." : `${v.blurb}. You’re ${depth}.`;
      tip.textContent = v.best;
    });

    const venues = h("div", { className: "chips" }, E.VENUES.map((v) => {
      const b = h("button", { type: "button", textContent: v.name, title: v.blurb });
      b.addEventListener("click", () => push({ env: v.id, amount: state.auto ? E.DEFAULTS.amount : state.amount || .8, auto: false }));
      watchers.push(() => b.setAttribute("aria-pressed", state.env === v.id));
      return b;
    }));
    const kinds = h("div", { className: "chips" }, E.CROWDS.map((c) => {
      const b = h("button", { type: "button", textContent: c.name, title: c.blurb });
      b.addEventListener("click", () => push({ crowdType: c.id, crowd: state.crowd || .4 }));
      watchers.push(() => b.setAttribute("aria-pressed", state.crowdType === c.id));
      return b;
    }));
    const crowdBox = h("div", { className: "crowdbox", id: "crowdbox", hidden: true }, kinds,
      slider("Reaction", "crowdReact", 0, 1, .01, (v) => (v < .25 ? "Steady" : v < .7 ? "Lively" : "Wild")),
      slider("Distance", "crowdFar", 0, 1, .01, (v) => (v < .15 ? "Close" : v < .55 ? "Around" : "Far")));
    const crowdRow = slider("Crowd", "crowd", 0, 1, .01, pct);
    const more = h("button", { type: "button", className: "more", "aria-expanded": "false", "aria-controls": "crowdbox", "aria-label": "Crowd settings", title: "Choose the crowd" },
      s("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" }, s("path", { d: "M1 4.5h14M1 11.5h14" }), s("circle", { cx: 5, cy: 4.5, r: 2.2 }), s("circle", { cx: 11, cy: 11.5, r: 2.2 })));
    more.addEventListener("click", () => { crowdBox.hidden = !crowdBox.hidden; more.setAttribute("aria-expanded", !crowdBox.hidden); });
    crowdRow.firstChild.append(more);

    const roar = h("button", { type: "button", className: "plain", textContent: "Make them roar" });
    roar.addEventListener("click", () => host.roar());

    const modeOn = (m) => E.modeOn(m, state);
    const modes = h("div", { className: "chips" }, E.MODES.map((m) => {
      const b = h("button", { type: "button", textContent: m.name });
      const on = () => modeOn(m);
      b.addEventListener("click", () => push(on() ? Object.fromEntries(Object.keys(m.set).map((k) => [k, E.DEFAULTS[k]])) : { ...m.set }));
      watchers.push(() => b.setAttribute("aria-pressed", on()));
      return b;
    }));

    const keyOut = h("strong"), bpmOut = h("strong"), tuneNote = h("p", { className: "caption" });
    const tuneBox = h("div", { className: "tunebox", id: "tunebox", hidden: true }, h("dl", {}, h("div", {}, h("dt", { textContent: "Key" }), h("dd", {}, keyOut)), h("div", {}, h("dt", { textContent: "BPM" }), h("dd", {}, bpmOut))), tuneNote);
    const tuneButton = h("button", { type: "button", className: "plain fold", textContent: "Key and BPM", "aria-expanded": "false", "aria-controls": "tunebox" });
    tuneButton.addEventListener("click", () => { tuneBox.hidden = !tuneBox.hidden; tuneButton.setAttribute("aria-expanded", !tuneBox.hidden); tune(null); });
    function tune(r, waiting = "Listening. This takes about ten seconds of music.") {
      if (tuneBox.hidden) return;
      if (!r) { keyOut.textContent = bpmOut.textContent = "–"; tuneNote.textContent = waiting; return; }
      const shift = state.semis + state.cents / 100 + (state.link ? 12 * Math.log2(state.speed) : 0), moved = Math.round(shift) !== 0, fast = Math.abs(state.speed - 1) > .004;
      const guess = (sure, text) => (sure ? text : `${text}?`);
      keyOut.textContent = guess(r.key.sure, E.keyName(r.key, Math.round(shift))); bpmOut.textContent = guess(r.bpm.sure, Math.round(r.bpm.bpm * state.speed));
      const was = [moved && E.keyName(r.key), fast && `${Math.round(r.bpm.bpm)} BPM`].filter(Boolean);
      tuneNote.textContent = [was.length && `Originally ${was.join(", ")}.`, `Could also be ${E.keyName(r.key.next, Math.round(shift))}${r.bpm.bpm * state.speed < 90 ? `, or ${Math.round(r.bpm.bpm * state.speed * 2)} BPM counted double` : ""}.`].filter(Boolean).join(" ");
    }

    const link = h("input", { type: "checkbox" });
    link.addEventListener("change", () => push({ link: link.checked }));
    watchers.push(() => { link.checked = state.link; });

    const eqLabels = ["Sub 60", "Bass 170", "Low mid 500", "Mid 1.5k", "Presence 5k", "Air 12k"];
    const eq = eqLabels.map((l, i) => slider(l, "eq", -12, 12, 1, (v) => `${signed(v)} dB`, {
      get: () => state.eq[i], zero: 0, put: (v) => push({ eq: state.eq.map((o, j) => (j === i ? v : o)) })
    }));

    const mixes = h("div", { className: "chips" }), name = h("input", { type: "text", placeholder: "Name this mix", maxLength: 30, "aria-label": "Mix name" });
    const loadMixes = async () => {
      const { mixes: all = {} } = await browser.storage.local.get("mixes");
      mixes.replaceChildren(...Object.entries(all).map(([n, set]) => {
        const use = h("button", { type: "button", textContent: n }), del = h("button", { type: "button", className: "del", textContent: "×", title: `Delete ${n}`, "aria-label": `Delete ${n}` });
        use.addEventListener("click", () => push({ ...E.DEFAULTS, ...set }));
        del.addEventListener("click", async () => { delete all[n]; await browser.storage.local.set({ mixes: all }); loadMixes(); });
        return h("span", { className: "mix" }, use, del);
      }));
    };
    const save = h("form", { className: "save" }, name, h("button", { className: "plain", textContent: "Save mix" }));
    save.addEventListener("submit", async (e) => {
      e.preventDefault();
      const n = name.value.trim(); if (!n) return name.focus();
      const { mixes: all = {} } = await browser.storage.local.get("mixes");
      all[n] = Object.fromEntries(Object.keys(E.DEFAULTS).filter((k) => !["auto", "intensity", "boost", "thin"].includes(k)).map((k) => [k, state[k]]));
      await browser.storage.local.set({ mixes: all }); name.value = ""; loadMixes();
    });
    loadMixes();

    const section = (id, title, ...kids) => h("section", { id, "aria-label": title }, h("h2", { textContent: title }), ...kids);
    const parts = {
      venue: section("venue", "Venue", map, caption, venues, tip,
        slider("Room", "amount", 0, 1, .01, pct), crowdRow, crowdBox,
        resets("venue", () => ["env", "amount", "seatX", "seatY", "crowd", "crowdType", "crowdReact", "crowdFar"], roar)),
      pitch: section("pitch", "Pitch and speed",
        slider("Pitch", "semis", -12, 12, 1, (v) => `${signed(v)} st`), slider("Fine tune", "cents", -50, 50, 1, (v) => `${signed(v)} ct`),
        slider("Speed", "speed", .25, 2, .01, (v) => `${v.toFixed(2)}×`),
        h("label", { className: "check" }, link, "Speed changes pitch too, like a record"),
        tuneButton, tuneBox,
        resets("pitch", () => ["semis", "cents", "speed", "link"])),
      tone: section("tone", "Tone",
        slider("Bass boost", "bass", 0, 1, .01, pct), slider("Punch", "punch", 0, 1, .01, pct), slider("Remove vocals", "vocal", 0, 1, .01, pct), slider("Width", "width", 0, 2, .01, pct),
        slider("8D orbit", "spin", 0, 1, .01, pct), slider("Lo-fi", "lofi", 0, 1, .01, pct), slider("Even loudness", "even", 0, 1, .01, pct), slider("Volume", "volume", 0, 2, .01, pct),
        h("h3", { textContent: "Equalizer" }), eq,
        resets("tone", () => ["bass", "punch", "vocal", "width", "spin", "lofi", "even", "volume", "eq"])),
      modes: section("modes", "Modes and mixes", modes, h("h3", { textContent: "Your mixes" }), mixes, save,
        resets("modes", () => E.MODES.filter(modeOn).flatMap((m) => Object.keys(m.set))))
    };
    root.append(...Object.values(parts));
    draw();
    return { parts, tune, get tuning() { return !tuneBox.hidden; }, load(next) { state = { ...E.DEFAULTS, ...next }; draw(); }, get state() { return state; } };
  }

  Object.assign(E, { createPanel, autoBar, resetBar, h });
})();

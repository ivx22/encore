// Runs in the page itself. Some players (SoundCloud, for one) never attach their <audio> to the page,
// so its events can't be seen; this announces them. It uses nothing from the extension, which means
// it keeps working, and play() with it, after Encore is updated or removed.
// It also checks whether a song's server lets this page process its sound. That has to be asked as the page:
// asked by the extension the answer is always yes, and the song then freezes when its next piece is refused.
(() => {
  const proto = HTMLMediaElement.prototype, play = proto.play, apply = Reflect.apply, Ev = MouseEvent;
  proto.play = {
    play() {
      const result = apply(play, this, []);
      try { if (!this.isConnected) document.dispatchEvent(new Ev("encore-media", { relatedTarget: this })); } catch {}
      return result;
    }
  }.play;
  const Sound = Audio;
  document.addEventListener("encore-check", (e) => {
    const el = e.relatedTarget, probe = new Sound(), tell = (type) => { probe.onloadedmetadata = probe.onerror = null; probe.removeAttribute("src"); document.dispatchEvent(new Ev(type, { relatedTarget: el })); };
    if (!el) return;
    probe.crossOrigin = "anonymous"; probe.preload = "metadata"; probe.muted = true;
    probe.onloadedmetadata = () => tell("encore-allowed"); probe.onerror = () => tell("encore-refused");
    probe.src = el.currentSrc;
  });
})();

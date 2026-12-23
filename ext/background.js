const popupURL = browser.runtime.getURL("popup.html");

async function run(command) {
  const [front] = await browser.tabs.query({ active: true, lastFocusedWindow: true }), loud = await browser.tabs.query({ audible: true });
  const { last } = await browser.storage.session.get("last");
  for (const id of new Set([front?.id, ...loud.map((t) => t.id), last])) {
    if (id === undefined) continue;
    const st = await browser.tabs.sendMessage(id, { type: "status" }).catch(() => null);
    if (st?.found) { browser.tabs.sendMessage(id, { type: "command", command, to: st.id }).catch(() => null); browser.storage.session.set({ last: id }); return; }
  }
}
browser.commands.onCommand.addListener(run);

// Chrome refuses a manifest with more than four default shortcuts, so Firefox gets the last two here.
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== "install" || !browser.commands.update) return;
  browser.commands.update({ name: "lower", shortcut: "Alt+Shift+Comma" });
  browser.commands.update({ name: "higher", shortcut: "Alt+Shift+Period" });
});

browser.runtime.onMessage.addListener((msg, sender) => {
  if (!sender.url?.startsWith(popupURL)) return;
  if (msg.shortcuts) return browser.commands.getAll().then((all) => all.filter((c) => !c.name.startsWith("_")));
  if (msg.editShortcuts) return (browser.commands.openShortcutSettings?.() ?? browser.tabs.create({ url: "chrome://extensions/shortcuts" })).then(() => null);
  // The floating window sits inside a web page, where Firefox withholds the tabs API, so it asks us to pass things on.
  if (!sender.tab) return;
  if (msg.studio) return browser.tabs.create({ url: browser.runtime.getURL("studio.html") }).then(() => null);
  if (msg.relay) return browser.tabs.sendMessage(sender.tab.id, msg.relay).catch(() => null);
});

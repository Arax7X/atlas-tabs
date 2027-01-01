// Runs the real popup (HTML + scripts) in jsdom against a fake chrome API.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const SRC = path.join(__dirname, "..", "src");

// Objects made inside the jsdom page come from another realm; copy them so deepEqual compares values.
const plain = (v) => JSON.parse(JSON.stringify(v));

function fakeChrome(tabs, stored = {}) {
  const calls = { update: [], remove: [], create: [], window: [] };
  let store = structuredClone(stored);
  let openTabs = structuredClone(tabs);
  return {
    calls,
    get store() { return store; },
    api: {
      tabs: {
        query: async () => structuredClone(openTabs),
        update: async (id, props) => calls.update.push([id, plain(props)]),
        remove: async (id) => { calls.remove.push(id); openTabs = openTabs.filter((t) => t.id !== id); },
        create: async (props) => calls.create.push(plain(props)),
      },
      windows: {
        create: async (props) => { calls.window.push(plain(props)); return { id: 7, tabs: [{ id: 70 }] }; },
        update: async (id, props) => calls.window.push([id, plain(props)]),
      },
      storage: {
        local: {
          get: async (key) => (key in store ? { [key]: structuredClone(store[key]) } : {}),
          set: async (obj) => { store = { ...store, ...structuredClone(obj) }; },
        },
      },
    },
  };
}

async function openPopup(chrome) {
  const html = fs.readFileSync(path.join(SRC, "popup.html"), "utf8")
    .replace(/<script src="[^"]+"><\/script>/g, "");
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  dom.window.chrome = chrome.api;
  dom.window.eval(fs.readFileSync(path.join(SRC, "workspaces.js"), "utf8"));
  dom.window.eval(fs.readFileSync(path.join(SRC, "popup.js"), "utf8"));
  await dom.window.atlasTabsReady;
  return dom.window;
}

const settle = () => new Promise((r) => setTimeout(r, 0));

const TABS = [
  { id: 1, title: "Docs <b>bold</b>", url: "https://example.com/docs", favIconUrl: "https://example.com/f.ico" },
  { id: 2, title: "Settings", url: "chrome://settings", favIconUrl: 'x" onerror="window.pwned=1' },
];

test("lists the open tabs with safe text and icons", async () => {
  const win = await openPopup(fakeChrome(TABS));
  const doc = win.document;
  assert.equal(doc.querySelector("#tab-count").textContent, "2");
  const rows = doc.querySelectorAll("#open-tabs .tab");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelector("strong").textContent, "Docs <b>bold</b>");
  assert.equal(rows[0].querySelector("b"), null, "titles are shown as text, not HTML");
  assert.equal(rows[1].querySelector("img").getAttribute("src").startsWith("data:image/gif"), true);
  assert.equal(win.pwned, undefined);
});

test("clicking a tab switches to it, the close button closes it", async () => {
  const chrome = fakeChrome(TABS);
  const doc = (await openPopup(chrome)).document;
  doc.querySelectorAll("#open-tabs .tab")[0].click();
  assert.deepEqual(chrome.calls.update, [[1, { active: true }]]);
  doc.querySelectorAll("#open-tabs .tab button")[1].click();
  await settle();
  assert.deepEqual(chrome.calls.remove, [2]);
  assert.equal(chrome.calls.update.length, 1, "closing does not also switch tabs");
  assert.equal(doc.querySelector("#tab-count").textContent, "1");
});

test("Enter on a focused tab switches to it", async () => {
  const chrome = fakeChrome(TABS);
  const win = await openPopup(chrome);
  const row = win.document.querySelector("#open-tabs .tab");
  row.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.deepEqual(chrome.calls.update, [[1, { active: true }]]);
});

test("saving a workspace stores only web pages and shows it", async () => {
  const chrome = fakeChrome(TABS);
  const win = await openPopup(chrome);
  const doc = win.document;
  doc.querySelector("#workspace-name").value = "Research";
  doc.querySelector("#workspace-form").dispatchEvent(new win.Event("submit", { cancelable: true }));
  await settle(); await settle();
  assert.equal(chrome.store.workspaces.length, 1);
  assert.deepEqual(chrome.store.workspaces[0].tabs, [{ title: "Docs <b>bold</b>", url: "https://example.com/docs" }]);
  assert.equal(doc.querySelector("#workspace-count").textContent, "1");
  assert.match(doc.querySelector("#status").textContent, /Saved 1 tab as Research/);
  assert.equal(doc.querySelector("#workspace-name").value, "");
});

test("saving with no web pages shows a message instead", async () => {
  const chrome = fakeChrome([{ id: 9, title: "New tab", url: "chrome://newtab" }]);
  const win = await openPopup(chrome);
  const doc = win.document;
  doc.querySelector("#workspace-name").value = "Nothing";
  doc.querySelector("#workspace-form").dispatchEvent(new win.Event("submit", { cancelable: true }));
  await settle(); await settle();
  assert.equal(chrome.store.workspaces, undefined);
  assert.match(doc.querySelector("#status").textContent, /No web pages/);
});

test("opening a workspace restores its tabs in the background", async () => {
  const saved = { workspaces: [{ name: "Read", tabs: [{ url: "https://a.test" }, { url: "https://b.test" }] }] };
  const chrome = fakeChrome([], saved);
  const doc = (await openPopup(chrome)).document;
  assert.equal(doc.querySelector("#open-tabs .empty").textContent, "No tabs in this window");
  doc.querySelector(".restore-workspace").click();
  await settle(); await settle();
  assert.deepEqual(chrome.calls.create, [
    { url: "https://a.test", active: false },
    { url: "https://b.test", active: false },
  ]);
  assert.match(doc.querySelector("#status").textContent, /Opened 2 tabs from Read/);
});

test("deleting a workspace removes only that one", async () => {
  const saved = { workspaces: [{ name: "One", tabs: [] }, { name: "Two", tabs: [] }] };
  const chrome = fakeChrome([], saved);
  const doc = (await openPopup(chrome)).document;
  doc.querySelectorAll(".delete-workspace")[0].click();
  await settle(); await settle();
  assert.deepEqual(chrome.store.workspaces.map((w) => w.name), ["Two"]);
  assert.equal(doc.querySelector("#workspace-count").textContent, "1");
});

test("choosing an export file imports its workspaces", async () => {
  const chrome = fakeChrome(TABS);
  const win = await openPopup(chrome);
  const input = win.document.querySelector("#import");
  const text = JSON.stringify({ atlasTabs: 1, workspaces: [{ name: "Work", tabs: [{ url: "https://example.com" }] }] });
  Object.defineProperty(input, "files", { value: [{ text: async () => text }] });
  input.dispatchEvent(new win.Event("change"));
  await settle();
  await settle();
  assert.equal(chrome.store.workspaces.length, 1);
  assert.match(win.document.querySelector("#status").textContent, /Imported 1 workspace/);
});

test("typing in the filter hides tabs that do not match", async () => {
  const win = await openPopup(fakeChrome(TABS));
  const input = win.document.querySelector("#filter");
  input.value = "SETTINGS";
  input.dispatchEvent(new win.Event("input"));
  const rows = [...win.document.querySelectorAll("#open-tabs .tab")];
  assert.deepEqual(rows.map((r) => r.hidden), [true, false]);
});

test("Close duplicates keeps the active copy and pinned tabs", async () => {
  const url = "https://example.com/";
  const chrome = fakeChrome([
    { id: 1, url }, { id: 2, url, active: true }, { id: 3, url, pinned: true }, { id: 4, url: "https://other.test/" },
  ]);
  const win = await openPopup(chrome);
  win.document.querySelector("#dedupe").click();
  await settle(); await settle(); await settle();
  assert.deepEqual(chrome.calls.remove, [1]);
  assert.match(win.document.querySelector("#status").textContent, /Closed 1 duplicate tab\./);
});

test("opening a workspace pins the tabs that were pinned", async () => {
  const tabs = [{ title: "Mail", url: "https://mail.test", pinned: true }];
  const chrome = fakeChrome([], { workspaces: [{ name: "Day", tabs }] });
  const doc = (await openPopup(chrome)).document;
  doc.querySelector(".restore-workspace").click();
  await settle();
  assert.deepEqual(chrome.calls.create, [{ url: "https://mail.test", active: false, pinned: true }]);
});

test("an address the browser refuses does not stop the other tabs opening", async () => {
  const tabs = [{ url: "http://" }, { url: "https://b.test" }];
  const chrome = fakeChrome([], { workspaces: [{ name: "Read", tabs }] });
  const create = chrome.api.tabs.create;
  chrome.api.tabs.create = async (props) => {
    if (props.url === "http://") throw new Error("Invalid url");
    return create(props);
  };
  const doc = (await openPopup(chrome)).document;
  doc.querySelector(".restore-workspace").click();
  await settle(); await settle();
  assert.deepEqual(chrome.calls.create, [{ url: "https://b.test", active: false }]);
  assert.match(doc.querySelector("#status").textContent, /Opened 1 of 2 tabs from Read/);
});

test("a deleted workspace can be brought back in its old place", async () => {
  const saved = { workspaces: [{ name: "One", tabs: [] }, { name: "Two", tabs: [] }] };
  const chrome = fakeChrome([], saved);
  const doc = (await openPopup(chrome)).document;
  doc.querySelectorAll(".delete-workspace")[0].click();
  await settle(); await settle();
  doc.querySelector("#status .undo").click();
  await settle(); await settle();
  assert.deepEqual(chrome.store.workspaces, saved.workspaces);
  assert.equal(doc.querySelector("#status").textContent, "Restored One.");
});

test("a long tab list scrolls on its own", () => {
  // jsdom does no layout, so this checks that the rule is still there.
  const css = fs.readFileSync(path.join(SRC, "popup.css"), "utf8");
  assert.match(css, /\.tab-list \{[^}]*max-height: \d+px;[^}]*overflow-y: auto;/);
});

test("saving says which tabs were left out, but does not count an empty new tab", async () => {
  const tabs = [
    { id: 1, title: "Docs", url: "https://example.com/" },
    { id: 2, title: "Notes", url: "file:///home/notes.pdf" },
    { id: 3, title: "New Tab", url: "chrome://newtab/" },
  ];
  const win = await openPopup(fakeChrome(tabs));
  const doc = win.document;
  doc.querySelector("#workspace-name").value = "Work";
  doc.querySelector("#workspace-form").dispatchEvent(new win.Event("submit", { cancelable: true }));
  await settle();
  await settle();
  assert.equal(doc.querySelector("#status").textContent.trim(), "Saved 1 tab as Work. 1 tab is not a web page and was left out.");
});

test("saving over a workspace can be undone", async () => {
  const old = { name: "Work", tabs: [{ title: "Old", url: "https://old.test/" }] };
  const other = { name: "Home", tabs: [] };
  const chrome = fakeChrome(TABS, { workspaces: [old, other] });
  const win = await openPopup(chrome);
  const doc = win.document;
  doc.querySelector("#workspace-name").value = "work";
  doc.querySelector("#workspace-form").dispatchEvent(new win.Event("submit", { cancelable: true }));
  await settle(); await settle();
  assert.match(doc.querySelector("#status").textContent, /Updated 1 tab as work/);
  doc.querySelector('[aria-label="Undo updating work"]').click();
  await settle(); await settle();
  assert.deepEqual(chrome.store.workspaces.find((w) => w.name === "Work"), old);
  assert.equal(chrome.store.workspaces.length, 2);
  assert.match(doc.querySelector("#status").textContent, /Restored the earlier Work/);
});

test("a workspace can be opened in a new window of its own", async () => {
  const tabs = [{ url: "https://mail.test", pinned: true }, { url: "https://b.test" }];
  const chrome = fakeChrome([], { workspaces: [{ name: "Day", tabs }] });
  const doc = (await openPopup(chrome)).document;
  doc.querySelector('[aria-label="Open workspace Day in a new window"]').click();
  await settle(); await settle();
  assert.deepEqual(chrome.calls.window, [{ url: "https://mail.test", focused: false }, [7, { focused: true }]]);
  assert.deepEqual(chrome.calls.update, [[70, { pinned: true }]]);
  assert.deepEqual(chrome.calls.create, [{ url: "https://b.test", active: false, windowId: 7 }]);
  assert.match(doc.querySelector("#status").textContent, /Opened 2 tabs from Day/);
});

test("an import that replaces a workspace can be undone", async () => {
  const mine = { name: "Work", tabs: [{ title: "Mine", url: "https://example.com/mine" }] };
  const chrome = fakeChrome(TABS, { workspaces: [mine] });
  const win = await openPopup(chrome);
  const input = win.document.querySelector("#import");
  const text = JSON.stringify({ atlasTabs: 1, workspaces: [{ name: "work", tabs: [{ url: "https://example.com/theirs" }] }] });
  Object.defineProperty(input, "files", { value: [{ text: async () => text }] });
  input.dispatchEvent(new win.Event("change"));
  await settle();
  await settle();
  assert.match(win.document.querySelector("#status").textContent, /replacing 1 of yours/);
  win.document.querySelector("#status .undo").click();
  await settle();
  await settle();
  assert.deepEqual(plain(chrome.store.workspaces), [mine]);
});

test("the keyboard stays in the list after closing a tab or deleting a workspace", async () => {
  const chrome = fakeChrome(TABS, { workspaces: [{ name: "Work", tabs: [{ url: "https://example.com" }] }] });
  const doc = (await openPopup(chrome)).document;
  const closeFirst = doc.querySelector("#open-tabs .tab button");
  closeFirst.focus();
  closeFirst.click();
  await settle();
  await settle();
  assert.equal(doc.activeElement, doc.querySelector("#open-tabs .tab button"));
  const remove = doc.querySelector(".delete-workspace");
  remove.focus();
  remove.click();
  await settle();
  await settle();
  assert.equal(doc.activeElement, doc.querySelector("#status .undo"));
  doc.activeElement.click();
  await settle();
  await settle();
  assert.equal(doc.activeElement, doc.querySelector("#workspace-name"));
});

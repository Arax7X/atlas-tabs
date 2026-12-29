const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/workspaces.js");

const NOW = new Date("2026-12-22T09:00:00Z");

test("createWorkspace keeps web pages and drops browser pages", () => {
  const ws = W.createWorkspace("  Research  ", [
    { title: "Docs", url: "https://example.com/docs" },
    { title: "Settings", url: "chrome://settings" },
    { title: "Local", url: "file:///home/a.txt" },
    { title: "Plain", url: "http://example.org" },
  ], NOW);
  assert.equal(ws.name, "Research");
  assert.equal(ws.createdAt, "2026-12-22T09:00:00.000Z");
  assert.deepEqual(ws.tabs.map((t) => t.url), ["https://example.com/docs", "http://example.org"]);
});

test("createWorkspace removes duplicate URLs and fills missing titles", () => {
  const ws = W.createWorkspace("Dupes", [
    { title: "A", url: "https://a.test/" },
    { title: "A again", url: "https://a.test/" },
    { url: "https://b.test/" },
  ], NOW);
  assert.deepEqual(ws.tabs, [
    { title: "A", url: "https://a.test/" },
    { title: "https://b.test/", url: "https://b.test/" },
  ]);
});

test("createWorkspace rejects an empty name or nothing to save", () => {
  assert.throws(() => W.createWorkspace("   ", [{ url: "https://a.test" }]), /name/);
  assert.throws(() => W.createWorkspace("Empty", [{ url: "chrome://newtab" }]), /No web pages/);
});

test("createWorkspace caps the name length", () => {
  const ws = W.createWorkspace("x".repeat(100), [{ url: "https://a.test" }], NOW);
  assert.equal(ws.name.length, W.MAX_NAME);
});

test("addWorkspace replaces a workspace with the same name", () => {
  const list = [{ name: "Work", tabs: [] }, { name: "Home", tabs: [] }];
  const updated = W.addWorkspace(list, { name: "work", tabs: [{ url: "https://a.test" }] });
  assert.deepEqual(updated.map((w) => w.name), ["Home", "work"]);
  assert.equal(list.length, 2, "input list is not changed");
});

test("removeWorkspace removes by index without changing the input", () => {
  const list = [{ name: "a" }, { name: "b" }, { name: "c" }];
  assert.deepEqual(W.removeWorkspace(list, 1).map((w) => w.name), ["a", "c"]);
  assert.equal(list.length, 3);
});

test("faviconSrc only allows web and image-data sources", () => {
  assert.equal(W.faviconSrc("https://a.test/icon.png"), "https://a.test/icon.png");
  assert.equal(W.faviconSrc("data:image/png;base64,AAA"), "data:image/png;base64,AAA");
  assert.equal(W.faviconSrc("javascript:alert(1)"), W.PLACEHOLDER_ICON);
  assert.equal(W.faviconSrc('x" onerror="alert(1)'), W.PLACEHOLDER_ICON);
  assert.equal(W.faviconSrc(undefined), W.PLACEHOLDER_ICON);
});

test("tabsToRestore skips anything that isn't a web page", () => {
  const urls = W.tabsToRestore({ tabs: [{ url: "https://a.test" }, { url: "javascript:void 0" }, {}] });
  assert.deepEqual(urls, ["https://a.test"]);
  assert.deepEqual(W.tabsToRestore(undefined), []);
});

test("export and import round trip, and unsafe addresses are dropped", () => {
  const ws = W.createWorkspace("A", [{ title: "x", url: "https://example.com" }], NOW);
  const back = W.importWorkspaces([], W.exportWorkspaces([ws]), NOW);
  assert.deepEqual(back.workspaces, [ws]);
  const bad = JSON.stringify({ atlasTabs: 1, workspaces: [{ name: "B", tabs: [{ url: "javascript:alert(1)" }] }] });
  assert.equal(W.importWorkspaces([], bad).count, 0);
  assert.throws(() => W.importWorkspaces([], "nope"), /JSON/);
});

require("node:test").test("an extra copy of a pinned tab is closed, the pinned one stays", () => {
  const { duplicateTabIds } = require("../src/workspaces.js");
  const url = "https://a.test/";
  require("node:assert").deepStrictEqual(duplicateTabIds([{ id: 1, url, pinned: true }, { id: 2, url }]), [2]);
  require("node:assert").deepStrictEqual(duplicateTabIds([{ id: 2, url }, { id: 1, url, pinned: true }]), [2]);
});

test("a tab that is still loading is saved too", () => {
  const tabs = [{ title: "", url: "", pendingUrl: "https://example.com/slow" }];
  assert.deepEqual(W.createWorkspace("w", tabs).tabs, [
    { title: "https://example.com/slow", url: "https://example.com/slow" },
  ]);
});

test("pinned tabs are remembered, also through export and import", () => {
  const saved = W.createWorkspace("w", [
    { url: "https://a.example/", pinned: true },
    { url: "https://b.example/", pinned: false },
  ]);
  const { workspaces } = W.importWorkspaces([], W.exportWorkspaces([saved]));
  assert.deepEqual(workspaces[0].tabs.map((t) => t.pinned === true), [true, false]);
});

test("duplicates include tabs that are still loading", () => {
  const { duplicateTabIds } = require("../src/workspaces.js");
  const url = "https://a.test/";
  assert.deepEqual(duplicateTabIds([{ id: 1, url }, { id: 2, url: "", pendingUrl: url }]), [2]);
});

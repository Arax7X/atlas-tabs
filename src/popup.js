const { createWorkspace, addWorkspace, removeWorkspace, faviconSrc, tabsToRestore } = globalThis.AtlasTabs;

const openTabs = document.querySelector("#open-tabs");
const workspaces = document.querySelector("#workspaces");
const tabCount = document.querySelector("#tab-count");
const workspaceCount = document.querySelector("#workspace-count");
const form = document.querySelector("#workspace-form");
const nameInput = document.querySelector("#workspace-name");
const status = document.querySelector("#status");

function showStatus(message) {
  status.textContent = message;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const [k, v] of Object.entries(props.attrs ?? {})) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

function empty(text) {
  return el("div", { className: "empty", textContent: text });
}

async function getSavedWorkspaces() {
  const result = await chrome.storage.local.get("workspaces");
  return Array.isArray(result.workspaces) ? result.workspaces : [];
}

async function renderTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  tabCount.textContent = String(tabs.length);
  openTabs.replaceChildren();
  if (!tabs.length) {
    openTabs.append(empty("No tabs in this window"));
    return;
  }
  for (const tab of tabs) {
    const close = el("button", { textContent: "×", title: "Close tab", attrs: { "aria-label": "Close tab" } });
    const item = el("div", { className: "tab", attrs: { role: "button", tabindex: "0" } }, [
      el("img", { src: faviconSrc(tab.favIconUrl), alt: "" }),
      el("div", { className: "tab-copy" }, [
        el("strong", { textContent: tab.title || "Untitled" }),
        el("span", { textContent: tab.url || "" }),
      ]),
      close,
    ]);
    const activate = () => chrome.tabs.update(tab.id, { active: true });
    item.addEventListener("click", activate);
    item.addEventListener("keydown", (event) => {
      if (event.target === item && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        activate();
      }
    });
    close.addEventListener("click", async (event) => {
      event.stopPropagation();
      const buttons = () => [...openTabs.querySelectorAll(".tab:not([hidden]) button")];
      const at = buttons().indexOf(close);
      await chrome.tabs.remove(tab.id);
      await renderTabs();
      // The list is drawn again, so hand the keyboard to the row that moved up.
      const rest = buttons();
      (rest[Math.min(at, rest.length - 1)] ?? filterInput).focus();
    });
    openTabs.append(item);
  }
  applyFilter();
}

async function renderWorkspaces() {
  const saved = await getSavedWorkspaces();
  workspaceCount.textContent = String(saved.length);
  workspaces.replaceChildren();
  if (!saved.length) {
    workspaces.append(empty("No saved workspaces"));
    return;
  }
  saved.forEach((workspace, index) => {
    const count = workspace.tabs?.length ?? 0;
    const remove = el("button", { className: "delete-workspace", textContent: "×", title: "Delete workspace", attrs: { "aria-label": `Delete workspace ${workspace.name}` } });
    const open = el("button", { className: "restore-workspace", textContent: "Open", title: "Restore workspace", attrs: { "aria-label": `Open workspace ${workspace.name}` } });
    const item = el("div", { className: "workspace" }, [
      el("div", { className: "tab-copy" }, [
        el("strong", { textContent: workspace.name }),
        el("span", { textContent: `${count} saved tab${count === 1 ? "" : "s"}` }),
      ]),
      remove,
      open,
    ]);
    open.addEventListener("click", () => openWorkspace(workspace, false));
    const apart = el("button", { className: "window-workspace", textContent: "Window", title: "Open in a new window", attrs: { "aria-label": `Open workspace ${workspace.name} in a new window` } });
    apart.addEventListener("click", () => openWorkspace(workspace, true));
    item.append(apart);
    remove.addEventListener("click", async (event) => {
      event.stopPropagation();
      await chrome.storage.local.set({ workspaces: removeWorkspace(await getSavedWorkspaces(), index) });
      showStatus(`Deleted ${workspace.name}. `);
      offerUndo(workspace, index);
      await renderWorkspaces();
      // The focused button went with the workspace; Undo is the natural next stop.
      status.querySelector(".undo").focus();
    });
    workspaces.append(item);
  });
}

async function openWorkspace(workspace, newWindow) {
  const urls = tabsToRestore(workspace);
  const pinned = new Set(workspace.tabs.filter((t) => t.pinned === true).map((t) => t.url));
  let windowId;
  let opened = 0;
  for (const url of urls) {
    try {
      if (newWindow && windowId === undefined) {
        // Focusing the new window closes this popup, so that waits until every tab is open.
        const created = await chrome.windows.create({ url, focused: false });
        windowId = created.id;
        if (pinned.has(url)) await chrome.tabs.update(created.tabs[0].id, { pinned: true });
      } else {
        await chrome.tabs.create({ url, active: false, ...(windowId !== undefined && { windowId }), ...(pinned.has(url) && { pinned: true }) });
      }
      opened += 1;
    } catch {
      // The browser refuses some addresses, such as "http://"; the rest still open.
    }
  }
  const some = opened < urls.length ? `${opened} of ${urls.length}` : String(opened);
  showStatus(`Opened ${some} tab${urls.length === 1 ? "" : "s"} from ${workspace.name}.`);
  if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true });
}

// One click deletes a workspace, so offer it back until the next message.
function offerUndo(workspace, index) {
  addUndo(`Undo deleting ${workspace.name}`, async () => {
    const saved = await getSavedWorkspaces();
    saved.splice(index, 0, workspace);
    return { saved, message: `Restored ${workspace.name}.` };
  });
}

function addUndo(label, restore) {
  const undo = el("button", { type: "button", className: "undo", textContent: "Undo", attrs: { "aria-label": label } });
  undo.addEventListener("click", async () => {
    const { saved, message } = await restore();
    await chrome.storage.local.set({ workspaces: saved });
    showStatus(message);
    await renderWorkspaces();
    nameInput.focus();
  });
  status.append(undo);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const workspace = createWorkspace(nameInput.value, tabs);
    const before = await getSavedWorkspaces();
    const after = addWorkspace(before, workspace);
    const verb = after.length === before.length ? "Updated" : "Saved";
    await chrome.storage.local.set({ workspaces: after });
    nameInput.value = "";
    const left = globalThis.AtlasTabs.unsavableCount(tabs);
    const warning = left ? ` ${left} tab${left === 1 ? " is not a web page and was" : "s are not web pages and were"} left out.` : "";
    showStatus(`${verb} ${workspace.tabs.length} tab${workspace.tabs.length === 1 ? "" : "s"} as ${workspace.name}.${warning} `);
    // Saving under a name in use replaces its tabs, which may not have been meant.
    const old = before.find((w) => String(w.name).toLowerCase() === workspace.name.toLowerCase());
    if (old) {
      addUndo(`Undo updating ${workspace.name}`, async () => ({
        saved: (await getSavedWorkspaces()).map((w) => (String(w.name).toLowerCase() === workspace.name.toLowerCase() ? old : w)),
        message: `Restored the earlier ${old.name}.`,
      }));
    }
    await renderWorkspaces();
  } catch (error) {
    showStatus(error.message);
  }
});

document.querySelector("#refresh").addEventListener("click", renderTabs);

document.querySelector("#dedupe").addEventListener("click", async () => {
  const ids = globalThis.AtlasTabs.duplicateTabIds(await chrome.tabs.query({ currentWindow: true }));
  for (const id of ids) await chrome.tabs.remove(id);
  showStatus(ids.length ? `Closed ${ids.length} duplicate tab${ids.length === 1 ? "" : "s"}.` : "No duplicate tabs.");
  await renderTabs();
});

const filterInput = document.querySelector("#filter");

function applyFilter() {
  const needle = filterInput.value.trim().toLowerCase();
  for (const row of openTabs.querySelectorAll(".tab")) {
    row.hidden = !row.querySelector(".tab-copy").textContent.toLowerCase().includes(needle);
  }
}

filterInput.addEventListener("input", applyFilter);

document.querySelector("#export").addEventListener("click", async () => {
  const text = globalThis.AtlasTabs.exportWorkspaces(await getSavedWorkspaces());
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  el("a", { href: url, download: "atlas-tabs.json" }).click();
  URL.revokeObjectURL(url);
});

document.querySelector("#import").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const before = await getSavedWorkspaces();
    const result = globalThis.AtlasTabs.importWorkspaces(before, text);
    await chrome.storage.local.set({ workspaces: result.workspaces });
    // A workspace of the same name is replaced, which may not have been meant.
    const replaced = before.filter((w) => !result.workspaces.includes(w)).length;
    showStatus(`Imported ${result.count} workspace${result.count === 1 ? "" : "s"}${replaced ? `, replacing ${replaced} of yours` : ""}. `);
    if (replaced) addUndo("Undo import", async () => ({ saved: before, message: "Restored your workspaces from before the import." }));
    await renderWorkspaces();
  } catch (error) {
    showStatus(error.message);
  }
  event.target.value = "";
});
globalThis.atlasTabsReady = Promise.all([renderTabs(), renderWorkspaces()]);

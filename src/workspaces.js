// Pure workspace logic, shared by the popup and the tests.
(function (root) {
  const PLACEHOLDER_ICON = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
  const MAX_NAME = 40;

  function isRestorable(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }

  // A tab that has not finished its first load has its address in pendingUrl only.
  function address(tab) {
    return tab.url || tab.pendingUrl;
  }

  // Open pages a workspace cannot hold, such as files and browser settings. An
  // empty new tab has nothing to lose, so it does not count.
  function unsavableCount(tabs) {
    return (tabs ?? []).map(address).filter((url) => url && !isRestorable(url) && !/^(about:(blank|newtab)|(chrome|edge|brave):\/\/(newtab|new-tab-page))\/?$/i.test(url)).length;
  }

  // Builds a workspace from the window's tabs: keeps web pages only, drops duplicates.
  function createWorkspace(name, tabs, now = new Date()) {
    const cleanName = String(name ?? "").trim().slice(0, MAX_NAME);
    if (!cleanName) throw new Error("Give the workspace a name.");
    const seen = new Set();
    const saved = [];
    for (const tab of tabs ?? []) {
      const url = address(tab);
      if (!isRestorable(url) || seen.has(url)) continue;
      seen.add(url);
      saved.push({ title: tab.title || url, url, ...(tab.pinned && { pinned: true }) });
    }
    if (!saved.length) throw new Error("No web pages to save in this window.");
    return { name: cleanName, createdAt: now.toISOString(), tabs: saved };
  }

  // Adds a workspace; one with the same name (any case) is replaced instead of duplicated.
  function addWorkspace(list, workspace) {
    const key = workspace.name.toLowerCase();
    return [...(list ?? []).filter((w) => String(w.name).toLowerCase() !== key), workspace];
  }

  function removeWorkspace(list, index) {
    return (list ?? []).filter((_, i) => i !== index);
  }

  // Only real image sources reach the <img>; anything else gets the blank placeholder.
  function faviconSrc(url) {
    return typeof url === "string" && /^(https?:\/\/|data:image\/)/i.test(url) ? url : PLACEHOLDER_ICON;
  }

  function tabsToRestore(workspace) {
    return (workspace?.tabs ?? []).map((t) => t.url).filter(isRestorable);
  }

  function exportWorkspaces(list) {
    return JSON.stringify({ atlasTabs: 1, workspaces: list ?? [] }, null, 2);
  }

  // Imported files are not trusted: names are trimmed and only web addresses are kept.
  function importWorkspaces(list, text, now = new Date()) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("That file is not valid JSON.");
    }
    if (data?.atlasTabs !== 1 || !Array.isArray(data.workspaces)) throw new Error("That is not an Atlas Tabs export.");
    let result = list ?? [];
    let count = 0;
    for (const entry of data.workspaces) {
      try {
        result = addWorkspace(result, createWorkspace(entry?.name, entry?.tabs, now));
        count += 1;
      } catch {
        // A workspace with no name or no web pages is skipped.
      }
    }
    return { workspaces: result, count };
  }

  // Ids of tabs that repeat an earlier web address. The active copy is the one kept.
  function duplicateTabIds(tabs) {
    const seen = new Set();
    // Active tab first, then pinned ones, so those are the copies that stay.
    const rank = (t) => (t.active ? 2 : 0) + (t.pinned ? 1 : 0);
    const ordered = [...(tabs ?? [])].sort((a, b) => rank(b) - rank(a));
    const extra = [];
    for (const tab of ordered) {
      const url = address(tab);
      if (!isRestorable(url)) continue;
      // A pinned tab is never closed, but it still counts as the copy that is open.
      if (seen.has(url) && !tab.pinned) extra.push(tab.id);
      else seen.add(url);
    }
    return extra;
  }

  const api = { unsavableCount, duplicateTabIds, exportWorkspaces, importWorkspaces, createWorkspace, addWorkspace, removeWorkspace, faviconSrc, tabsToRestore, isRestorable, PLACEHOLDER_ICON, MAX_NAME };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AtlasTabs = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

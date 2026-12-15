const openTabs = document.querySelector("#open-tabs");
const workspaces = document.querySelector("#workspaces");
const tabCount = document.querySelector("#tab-count");
const workspaceCount = document.querySelector("#workspace-count");
const form = document.querySelector("#workspace-form");
const nameInput = document.querySelector("#workspace-name");

async function getSavedWorkspaces() {
  const result = await chrome.storage.local.get("workspaces");
  return result.workspaces ?? [];
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

async function renderTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  tabCount.textContent = String(tabs.length);
  openTabs.replaceChildren();

  if (!tabs.length) {
    openTabs.innerHTML = '<div class="empty">No tabs in this window</div>';
    return;
  }

  for (const tab of tabs) {
    const item = document.createElement("div");
    item.className = "tab";
    item.setAttribute("role", "button");
    item.innerHTML = `
      <img src="${tab.favIconUrl || "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="}" alt="" />
      <div class="tab-copy">
        <strong>${escapeHtml(tab.title || "Untitled")}</strong>
        <span>${escapeHtml(tab.url || "")}</span>
      </div>
      <button title="Close tab" aria-label="Close tab">×</button>
    `;
    item.addEventListener("click", () => chrome.tabs.update(tab.id, { active: true }));
    item.querySelector("button").addEventListener("click", (event) => {
      event.stopPropagation();
      chrome.tabs.remove(tab.id).then(renderTabs);
    });
    openTabs.append(item);
  }
}

async function renderWorkspaces() {
  const saved = await getSavedWorkspaces();
  workspaceCount.textContent = String(saved.length);
  workspaces.replaceChildren();

  if (!saved.length) {
    workspaces.innerHTML = '<div class="empty">No saved workspaces</div>';
    return;
  }

  saved.forEach((workspace, index) => {
    const item = document.createElement("div");
    item.className = "workspace";
    item.innerHTML = `
      <div class="tab-copy">
        <strong>${escapeHtml(workspace.name)}</strong>
        <span>${workspace.tabs.length} saved tab(s)</span>
      </div>
      <button class="delete-workspace" title="Delete workspace" aria-label="Delete workspace">×</button>
      <button title="Restore workspace" aria-label="Restore workspace">Open</button>
    `;
    item.querySelector("[title='Restore workspace']").addEventListener("click", async () => {
      for (const tab of workspace.tabs) {
        await chrome.tabs.create({ url: tab.url, active: false });
      }
    });
    item.querySelector(".delete-workspace").addEventListener("click", async (event) => {
      event.stopPropagation();
      const updated = saved.filter((_, savedIndex) => savedIndex !== index);
      await chrome.storage.local.set({ workspaces: updated });
      await renderWorkspaces();
    });
    workspaces.append(item);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const saved = await getSavedWorkspaces();
  saved.push({
    name: nameInput.value.trim(),
    createdAt: new Date().toISOString(),
    tabs: tabs
      .filter((tab) => tab.url && /^https?:/.test(tab.url))
      .map((tab) => ({ title: tab.title, url: tab.url })),
  });
  await chrome.storage.local.set({ workspaces: saved });
  nameInput.value = "";
  await renderWorkspaces();
});

document.querySelector("#refresh").addEventListener("click", renderTabs);
renderTabs();
renderWorkspaces();

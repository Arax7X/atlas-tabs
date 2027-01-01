# Atlas Tabs

Type in **Filter open tabs** to narrow the list. **Close duplicates** closes repeated web addresses and keeps the active and pinned tabs.

Atlas Tabs is an original Chrome/Chromium extension for saving a window's tabs as named workspaces and reopening them later.

## Features

- Lists tabs in the active window
- Activates or closes tabs from the popup
- Saves HTTP/HTTPS tabs as named workspaces, skipping duplicates
- Saving under an existing name updates that workspace instead of adding a copy, with **Undo** to get the earlier tabs back
- Restores saved workspaces in background tabs, pinned ones pinned again
- **Window** opens a workspace in a new window of its own
- Undo after deleting a workspace
- Keyboard friendly: Tab to a row, Enter to switch to it
- Uses Chrome local storage

## Load for development

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Choose **Load unpacked**
4. Select this repository directory

## Tests

```bash
npm install
npm test
```

`test/workspaces.test.js` covers the workspace logic in `src/workspaces.js`. `test/popup.test.js` runs the real popup in jsdom against a fake `chrome` API and checks listing, switching, closing, saving, restoring and deleting.

## Notes

Chrome extension APIs and storage are browser-provided. Workspace data stays in local extension storage unless Chrome sync storage is added later.

## Export and import

Export saves your workspaces to `atlas-tabs.json`. Import adds them on another computer; a workspace with the same name is replaced, and **Undo** brings the earlier ones back.

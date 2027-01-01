# Changelog

- Closing a tab or deleting a workspace with the keyboard no longer loses your place.

- An import that replaces workspaces says so and can be undone.

- A workspace can be opened in a new window of its own.

- Saving over an existing workspace can be undone.

- Saving says when some tabs, such as local files, were left out.

- A long list of open tabs scrolls by itself instead of pushing saved workspaces out of view.

- A deleted workspace can be brought back with Undo.

- Close duplicates also finds copies that are still loading.

- Opening a workspace no longer stops at an address the browser refuses.

- A workspace remembers which tabs were pinned and pins them again when opened.

- Saving a window no longer drops tabs that are still loading.

- Close duplicates now also closes an extra copy of a tab you have pinned.

- Close duplicates button; the active copy and pinned tabs stay.

- Filter box for the open tabs.

## 0.2.0

- Duplicate URLs are saved once, and saving under an existing name replaces that workspace.
- The popup shows a message after saving, opening or deleting, and when there's nothing to save.
- Tab icons only load from web or image-data addresses, and the popup builds its rows without HTML strings.
- Tab rows can be reached with the keyboard.
- Added unit tests and popup tests that run in CI.

## 0.1.0

- First release: list, switch and close tabs; save and restore workspaces.

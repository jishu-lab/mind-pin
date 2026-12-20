import { DROPDOWN_CSS } from '../dropdown-style';

export const SIDEBAR_CSS = `
* { box-sizing: border-box; }
html, body {
  margin: 0;
  height: 100%;
  background: var(--vscode-sideBar-background);
  color: var(--vscode-sideBar-foreground);
  font-family: var(--vscode-font-family);
  font-size: var(--vscode-font-size);
  font-weight: var(--vscode-font-weight);
}
button, select { font: inherit; color: inherit; }
button { cursor: pointer; }
#app {
  min-height: 100%;
  padding: 8px 10px 18px;
}
.toolbar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  margin-bottom: 6px;
}
.icon-button, .add {
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--vscode-foreground);
}
.icon-button:hover, .add:hover, .icon-button:focus-visible, .add:focus-visible {
  background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground));
}
.sort-wrap { position: relative; display: inline-flex; align-items: center; }
.sort-wrap select {
  height: 22px;
  border: 1px solid var(--vscode-dropdown-border, transparent);
  border-radius: 4px;
  background: var(--vscode-dropdown-background);
  color: var(--vscode-dropdown-foreground);
  font-size: 12px;
  padding: 0 16px 0 6px;
  appearance: none;
  outline: none;
}
.sort-wrap select:hover, .sort-wrap select:focus {
  background: var(--vscode-dropdown-background);
  border-color: var(--vscode-focusBorder, var(--vscode-dropdown-border, transparent));
}
.sort-wrap::after {
  content: "";
  position: absolute;
  right: 6px;
  width: 5px;
  height: 5px;
  border-right: 1.4px solid var(--vscode-foreground);
  border-bottom: 1.4px solid var(--vscode-foreground);
  transform: translateY(-2px) rotate(45deg);
  opacity: 0.7;
  pointer-events: none;
}
.chips, .tags { display: flex; flex-wrap: wrap; gap: 6px; }
.chips { margin-bottom: 8px; }
.tags { margin-bottom: 12px; }
.chip, .tag-chip {
  border: none;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  line-height: 18px;
  background: transparent;
  color: var(--vscode-descriptionForeground);
}
.chip[aria-pressed="true"] {
  background: var(--vscode-inputOption-activeBackground, var(--vscode-list-inactiveSelectionBackground));
  color: var(--vscode-inputOption-activeForeground, var(--vscode-foreground));
  border: 1px solid var(--vscode-inputOption-activeBorder, transparent);
}
.tag-chip {
  background: var(--vscode-input-background);
  color: var(--vscode-foreground);
  border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent));
}
.tag-chip[aria-pressed="true"] {
  background: var(--vscode-inputOption-activeBackground, var(--vscode-list-inactiveSelectionBackground));
  color: var(--vscode-inputOption-activeForeground, var(--vscode-foreground));
  border-color: var(--vscode-focusBorder);
}
.group { margin: 0 0 12px; padding-left: 8px; }
.group.current { box-shadow: inset 2px 0 0 var(--vscode-focusBorder, var(--vscode-textLink-foreground)); }
.group.unclassified { box-shadow: inset 2px 0 0 var(--vscode-editorWarning-foreground, #cca700); }
.group-head, .branch-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  width: 100%;
  padding: 2px 4px;
  border: none;
  background: transparent;
  text-align: left;
}
.group-title {
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.group-count, .kept, .meta, .empty {
  color: var(--vscode-descriptionForeground);
}
.group-count { font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; }
.current-badge {
  font-size: 10px;
  line-height: 14px;
  padding: 0 6px;
  border-radius: 8px;
  text-transform: none;
  letter-spacing: 0;
  font-weight: 600;
  background: var(--vscode-badge-background);
  color: var(--vscode-badge-foreground);
}
.branch-row { border-radius: 4px; cursor: pointer; }
.branch-row:hover { background: var(--vscode-list-hoverBackground); }
.branch-name { font-size: 13px; }
.kept { margin-left: auto; font-size: 12px; }
.chevron {
  width: 12px;
  height: 12px;
  display: inline-flex;
  color: var(--vscode-foreground);
  opacity: 0.75;
}
.note {
  position: relative;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  align-items: flex-start;
  width: 100%;
  margin: 1px 0;
  padding: 6px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  text-align: left;
  color: inherit;
}
.note:hover, .note:focus-within { background: var(--vscode-list-hoverBackground); }
.check {
  width: 15px;
  height: 15px;
  margin-top: 2px;
  border-radius: 50%;
  border: 1.5px solid var(--vscode-foreground);
  background: transparent;
  opacity: 0.55;
  padding: 0;
}
.check:hover, .check:focus-visible { opacity: 1; border-color: var(--vscode-focusBorder); }
button.title {
  display: block;
  width: 100%;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  font-size: 13px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 11px;
}
.pill {
  font-size: 10px;
  font-weight: 650;
  line-height: 16px;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--vscode-badge-background);
  color: var(--vscode-badge-foreground);
}
.pill.tag {
  background: var(--vscode-input-background);
  color: var(--vscode-foreground);
  border: 1px solid var(--vscode-widget-border, transparent);
  font-weight: 500;
}
.pri.high {
  color: var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c));
  background: color-mix(in srgb, var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c)) 16%, transparent);
}
.pri.medium {
  color: var(--vscode-editorWarning-foreground, #cca700);
  background: color-mix(in srgb, var(--vscode-editorWarning-foreground, #cca700) 18%, transparent);
}
.pri.low {
  color: var(--vscode-editorInfo-foreground, #3794ff);
  background: color-mix(in srgb, var(--vscode-editorInfo-foreground, #3794ff) 16%, transparent);
}
.reminder {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--vscode-textLink-foreground);
}
.actions {
  display: none;
  position: absolute;
  right: 4px;
  top: 4px;
  gap: 2px;
  padding-left: 10px;
  background: var(--vscode-list-hoverBackground);
}
.note:hover .actions, .note:focus-within .actions { display: flex; }
.empty { margin: 4px 4px 8px; font-size: 12px; line-height: 1.4; }
.menu {
  position: fixed;
  z-index: 5;
  min-width: 140px;
  padding: 4px;
  border-radius: 6px;
  border: 1px solid var(--vscode-widget-border, var(--vscode-menu-border, transparent));
  background: var(--vscode-menu-background, var(--vscode-editorWidget-background));
  color: var(--vscode-menu-foreground, var(--vscode-foreground));
  box-shadow: 0 8px 24px var(--vscode-widget-shadow, transparent);
}
.menu button {
  display: flex;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: inherit;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 12px;
}
.menu button:hover, .menu button:focus-visible {
  background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground));
  color: var(--vscode-menu-selectionForeground, var(--vscode-list-activeSelectionForeground));
}
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
${DROPDOWN_CSS}
.sort-wrap select {
  background-color: var(--vscode-dropdown-background);
  color: var(--vscode-dropdown-foreground);
  border-color: var(--vscode-dropdown-border, transparent);
}
`;

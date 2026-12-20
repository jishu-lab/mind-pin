import { DROPDOWN_CSS } from '../dropdown-style';

export const QUICK_NOTE_CSS = `
* { box-sizing: border-box; }
html, body {
  margin: 0;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-editor-foreground);
  font-family: var(--vscode-font-family);
  font-size: var(--vscode-font-size);
  font-weight: var(--vscode-font-weight);
}
body {
  min-height: 100vh;
}
button, input, select, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
.canvas {
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 11vh 24px 32px;
}
.card {
  width: min(560px, 100%);
  background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
  color: var(--vscode-editorWidget-foreground, var(--vscode-editor-foreground));
  border: 1px solid var(--vscode-widget-border, var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent)));
  border-radius: 8px;
  box-shadow: 0 16px 40px var(--vscode-widget-shadow, transparent);
  padding: 16px 16px 14px;
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.card-head h1 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.card-head h1 svg { display: block; opacity: 0.9; }
.card-head p {
  margin: 0;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  text-align: right;
}
textarea {
  display: block;
  width: 100%;
  min-height: 108px;
  resize: vertical;
  padding: 10px 12px;
  border-radius: 4px;
  border: 1px solid var(--vscode-focusBorder);
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  line-height: 1.45;
  outline: none;
}
textarea::placeholder { color: var(--vscode-input-placeholderForeground); }
textarea:focus {
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 1px var(--vscode-focusBorder);
}
.validation {
  min-height: 0;
  margin: 6px 2px 0;
  color: var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c));
  font-size: 12px;
}
.validation:empty { display: none; }
.fields {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  align-items: center;
  margin-top: 14px;
}
.field {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.field-label {
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  white-space: nowrap;
}
.select-wrap { position: relative; display: inline-flex; align-items: center; }
.select-wrap .adornment {
  position: absolute;
  left: 8px;
  display: none;
  pointer-events: none;
  color: var(--vscode-foreground);
  opacity: 0.85;
}
.select-wrap.has-adornment .adornment { display: inline-flex; }
.select-wrap select,
.tag-input,
.custom-interval input {
  height: 26px;
  border-radius: 4px;
  border: 1px solid var(--vscode-dropdown-border, var(--vscode-input-border, transparent));
  background: var(--vscode-dropdown-background, var(--vscode-input-background));
  color: var(--vscode-dropdown-foreground, var(--vscode-input-foreground));
  padding: 0 22px 0 8px;
  font-size: 12px;
  outline: none;
  appearance: none;
}
.select-wrap select:focus,
.tag-input:focus {
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 1px var(--vscode-focusBorder);
}
.select-wrap.has-adornment select { padding-left: 24px; }
.select-wrap::after {
  content: "";
  position: absolute;
  right: 8px;
  width: 6px;
  height: 6px;
  border-right: 1.5px solid var(--vscode-foreground);
  border-bottom: 1.5px solid var(--vscode-foreground);
  transform: translateY(-2px) rotate(45deg);
  opacity: 0.75;
  pointer-events: none;
}
.tag-input { width: 140px; padding-right: 8px; }
.tag-input::placeholder { color: var(--vscode-input-placeholderForeground); }
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.dot.low { background: var(--vscode-editorInfo-foreground, #3794ff); }
.dot.medium { background: var(--vscode-editorWarning-foreground, #cca700); }
.dot.high { background: var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c)); }
.helper {
  margin: 8px 0 0;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  line-height: 1.4;
}
.divider {
  height: 1px;
  margin: 14px 0 12px;
  background: var(--vscode-widget-border, var(--vscode-panel-border, transparent));
}
.remind-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.remind {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}
.remind input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--vscode-focusBorder, var(--vscode-button-background));
}
.custom-interval {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
}
.custom-interval[hidden] { display: none; }
.custom-interval input {
  width: 72px;
  padding: 0 8px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border-color: var(--vscode-input-border, var(--vscode-dropdown-border, transparent));
}
.custom-interval input:focus {
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 1px var(--vscode-focusBorder);
}
.date-interval {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.date-interval[hidden] { display: none; }
.date-interval input {
  height: 26px;
  border-radius: 4px;
  border: 1px solid var(--vscode-input-border, var(--vscode-dropdown-border, transparent));
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  padding: 0 8px;
  font-size: 12px;
  outline: none;
  color-scheme: inherit;
}
.date-interval input:focus {
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 1px var(--vscode-focusBorder);
}
.date-interval input[type="date"] { width: 132px; }
.date-interval input[type="time"] { width: 108px; }
body.vscode-dark .date-interval input::-webkit-calendar-picker-indicator,
body.vscode-high-contrast .date-interval input::-webkit-calendar-picker-indicator {
  filter: invert(1);
  opacity: 0.9;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
}
.footer p {
  margin: 0;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
}
.actions { display: flex; gap: 8px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.actions button {
  height: 28px;
  border: none;
  border-radius: 4px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.actions button[hidden] { display: none; }
.actions button:focus-visible {
  outline: 1px solid var(--vscode-focusBorder);
  outline-offset: 2px;
}
.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}
.primary:hover { background: var(--vscode-button-hoverBackground, var(--vscode-button-background)); }
.secondary {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
}
.secondary:hover { background: var(--vscode-button-secondaryHoverBackground, var(--vscode-button-secondaryBackground)); }
.hint { opacity: 0.8; font-size: 11px; }
@media (max-width: 560px) {
  .card-head { flex-direction: column; align-items: flex-start; }
  .card-head p { text-align: left; }
  .footer { flex-direction: column; align-items: stretch; }
  .actions { justify-content: flex-end; }
}
${DROPDOWN_CSS}
`;

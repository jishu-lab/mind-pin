/** Native select popups follow the VS Code theme, including Windows Chromium. */
export const DROPDOWN_CSS = `
body.vscode-light,
body.vscode-high-contrast-light { color-scheme: light; }
body.vscode-dark,
body.vscode-high-contrast { color-scheme: dark; }
select {
  color-scheme: inherit;
  background-color: var(--vscode-dropdown-background);
  color: var(--vscode-dropdown-foreground);
  border-color: var(--vscode-dropdown-border, var(--vscode-contrastBorder, transparent));
}
select option,
select optgroup {
  background-color: var(--vscode-dropdown-listBackground, var(--vscode-dropdown-background));
  color: var(--vscode-dropdown-foreground);
}
`;

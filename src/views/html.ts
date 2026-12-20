import { safeJsonForScript } from '../util/json';

export function contentSecurityPolicy(nonce: string, cspSource: string): string {
  return [
    "default-src 'none'",
    `style-src 'nonce-${nonce}'`,
    `script-src 'nonce-${nonce}' ${cspSource}`,
    `img-src ${cspSource} data:`,
    `font-src ${cspSource}`,
    "base-uri 'none'",
  ].join('; ');
}

export function renderDocument(options: {
  title: string;
  nonce: string;
  cspSource: string;
  css: string;
  body: string;
  scriptUri: string;
  state: unknown;
}): string {
  const csp = contentSecurityPolicy(options.nonce, options.cspSource);
  const state = safeJsonForScript(options.state);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${options.title}</title>
<style nonce="${options.nonce}">${options.css}</style>
</head>
<body>
${options.body}
<script nonce="${options.nonce}">window.__PINGNOTES_STATE__ = ${state};</script>
<script nonce="${options.nonce}" src="${options.scriptUri}"></script>
</body>
</html>`;
}

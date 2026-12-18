export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | undefined> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) {
      node.setAttribute(key, value);
    }
  }
  for (const child of children) {
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function svgIcon(path: string, size = 14): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const node = document.createElementNS(ns, 'svg');
  node.setAttribute('viewBox', '0 0 16 16');
  node.setAttribute('width', String(size));
  node.setAttribute('height', String(size));
  node.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(ns, 'path');
  shape.setAttribute('fill', 'currentColor');
  shape.setAttribute('d', path);
  node.append(shape);
  return node;
}

export const ICON = {
  note: 'M3 2.5h7.2L13.5 6v7.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zm6.8 1.2V6H13L9.8 3.7zM4.5 8h7v1.2h-7V8zm0 2.4h5v1.2h-5V10.4z',
  branch: 'M5 2.2a1.6 1.6 0 0 0-1 2.9v5.8a1.6 1.6 0 1 0 1.2 0V8.2c.7.5 1.5.8 2.4.8h2.2a1.6 1.6 0 1 0 0-1.2H7.6c-.8 0-1.5-.3-2-.7V5.1A1.6 1.6 0 0 0 5 2.2z',
  add: 'M7.2 1.6h1.6V7.2h5.6v1.6H8.8v5.6H7.2V8.8H1.6V7.2h5.6V1.6z',
  clock: 'M8 1.4a6.6 6.6 0 1 0 0 13.2A6.6 6.6 0 0 0 8 1.4zm.7 3.1v3.2l2.2 1.3-.7 1.1-2.8-1.7V4.5h1.3z',
  trash: 'M6.2 2.2h3.6l.4 1.1H13v1.3H3V3.3h2.8l.4-1.1zM4.2 5.6h7.6l-.5 8.1a1 1 0 0 1-1 .9H5.7a1 1 0 0 1-1-.9l-.5-8.1z',
  move: 'M3 8.2h7.2l-2-2 .9-.9L13 8.6 9.1 12.5l-.9-.9 2-2H3V8.2z',
  flag: 'M3.2 2h1.1v12H3.2V2zm1.1 1.2h7.4L10 5.6l1.7 2.4H4.3V3.2z',
  chevron: 'M6 3.2 10.8 8 6 12.8 4.9 11.7 8.6 8 4.9 4.3 6 3.2z',
} as const;

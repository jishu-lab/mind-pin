import type { SidebarViewState } from '../messages';
import { SIDEBAR_CSS } from './style';
import { renderDocument } from '../html';

export function renderSidebarHtml(options: {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  state: SidebarViewState;
}): string {
  return renderDocument({
    title: 'Project Notes',
    nonce: options.nonce,
    cspSource: options.cspSource,
    css: SIDEBAR_CSS,
    body: '<div id="app"></div>',
    scriptUri: options.scriptUri,
    state: options.state,
  });
}

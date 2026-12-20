import { buildSidebar, type SidebarModel } from '../../store/grouping';
import type { Note, ScopeFilter, SortMode } from '../../types';
import type { SidebarToHost } from '../messages';

export interface SidebarUiState {
  scopeFilter: ScopeFilter;
  tag: string | null;
  sort: SortMode;
  expanded: string[];
}

export function defaultSidebarUi(): SidebarUiState {
  return { scopeFilter: 'all', tag: null, sort: 'priority', expanded: [] };
}

export function normalizeSidebarUi(stored: Partial<SidebarUiState> | undefined): SidebarUiState {
  return {
    scopeFilter: stored?.scopeFilter === 'branch' || stored?.scopeFilter === 'unclassified' ? stored.scopeFilter : 'all',
    tag: typeof stored?.tag === 'string' ? stored.tag : null,
    sort: stored?.sort === 'recency' ? 'recency' : 'priority',
    expanded: Array.isArray(stored?.expanded) ? stored.expanded.filter((item) => typeof item === 'string') : [],
  };
}

export function applySidebarMessage(ui: SidebarUiState, message: SidebarToHost): SidebarUiState {
  if (message.type === 'filter') {
    return { ...ui, scopeFilter: message.scope };
  }
  if (message.type === 'tag') {
    return { ...ui, tag: message.tag };
  }
  if (message.type === 'sort') {
    return { ...ui, sort: message.sort };
  }
  if (message.type === 'toggleBranch') {
    const expanded = ui.expanded.includes(message.scope)
      ? ui.expanded.filter((scope) => scope !== message.scope)
      : [...ui.expanded, message.scope];
    return { ...ui, expanded };
  }
  return ui;
}

export function sidebarModelFor(
  notes: readonly Note[],
  ui: SidebarUiState,
  currentBranch: string,
  now: Date,
): SidebarModel {
  return buildSidebar(notes, {
    currentBranch,
    scopeFilter: ui.scopeFilter,
    tagFilter: ui.tag,
    sort: ui.sort,
    now,
  });
}

export function visibleNoteTitles(model: SidebarModel): string[] {
  const titles: string[] = [];
  for (const note of model.pinned?.notes ?? []) {
    titles.push(note.title);
  }
  for (const note of model.unclassified?.notes ?? []) {
    titles.push(note.title);
  }
  for (const branch of model.others?.branches ?? []) {
    for (const note of branch.notes) {
      titles.push(note.title);
    }
  }
  return titles;
}

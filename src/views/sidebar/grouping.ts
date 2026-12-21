import { PRIORITY_RANK, UNCLASSIFIED } from '../../constants';
import type { Note, ScopeFilter, SortMode } from '../../types';
import { firstLine, formatRelativeTime, priorityLabel, scopeLabel } from '../../util/text';
import { reminderLabel } from '../../reminders/interval';
import { isOpen } from '../../reminders/schedule';

export interface MoveTarget {
  id: string;
  label: string;
}

export interface NoteListItem {
  id: string;
  title: string;
  scope: string;
  tag?: string;
  priority: Note['priority'];
  priorityLabel: string | null;
  relativeTime: string;
  reminderLabel?: string;
  moveTargets: MoveTarget[];
  createdAt: string;
}

export interface BranchGroup {
  scope: string;
  title: string;
  count: number;
  notes: NoteListItem[];
}

export interface SidebarModel {
  currentBranch: string;
  hasGitBranch: boolean;
  scopeFilter: ScopeFilter;
  tagFilter: string | null;
  sort: SortMode;
  counts: { all: number; branch: number; unclassified: number };
  tags: string[];
  pinned: BranchGroup | null;
  unclassified: BranchGroup | null;
  others: { total: number; branches: BranchGroup[] } | null;
}

export function buildSidebar(
  notes: readonly Note[],
  options: {
    currentBranch: string;
    scopeFilter: ScopeFilter;
    tagFilter: string | null;
    sort: SortMode;
    now: Date;
  },
): SidebarModel {
  const open = notes.filter(isOpen);
  const hasGitBranch = options.currentBranch !== UNCLASSIFIED;
  const counts = {
    all: open.length,
    branch: hasGitBranch ? open.filter((note) => note.scope === options.currentBranch).length : 0,
    unclassified: open.filter((note) => note.scope === UNCLASSIFIED).length,
  };
  const tags = uniqueTags(open);
  const tagFilter = options.tagFilter && tags.includes(options.tagFilter) ? options.tagFilter : null;
  const filtered = tagFilter ? open.filter((note) => note.tag === tagFilter) : open;

  const pinned = pinnedGroup(filtered, options, hasGitBranch);
  const unclassifiedNotes = filtered.filter((note) => note.scope === UNCLASSIFIED);
  const showUnclassified =
    hasGitBranch &&
    (options.scopeFilter === 'unclassified' || (options.scopeFilter === 'all' && unclassifiedNotes.length > 0));
  const unclassified = showUnclassified ? makeGroup(UNCLASSIFIED, filtered, options) : null;

  const otherScopes = [...new Set(filtered.map((note) => note.scope))]
    .filter((scope) => scope !== options.currentBranch && scope !== UNCLASSIFIED)
    .sort((a, b) => a.localeCompare(b));
  const branches =
    options.scopeFilter === 'all'
      ? otherScopes.map((scope) => makeGroup(scope, filtered, options))
      : [];

  return {
    currentBranch: options.currentBranch,
    hasGitBranch,
    scopeFilter: options.scopeFilter,
    tagFilter,
    sort: options.sort,
    counts,
    tags,
    pinned,
    unclassified,
    others: branches.length
      ? { total: branches.reduce((sum, branch) => sum + branch.count, 0), branches }
      : null,
  };
}

export function sortNotes(notes: readonly Note[], sort: SortMode): Note[] {
  return [...notes].sort((a, b) => compareNotes(a, b, sort));
}

function pinnedGroup(
  notes: readonly Note[],
  options: { currentBranch: string; scopeFilter: ScopeFilter; sort: SortMode; now: Date },
  hasGitBranch: boolean,
): BranchGroup | null {
  if (options.scopeFilter === 'unclassified') {
    return null;
  }
  if (!hasGitBranch) {
    if (options.scopeFilter === 'branch') {
      return { scope: UNCLASSIFIED, title: 'Unclassified', count: 0, notes: [] };
    }
    return makeGroup(UNCLASSIFIED, notes, options);
  }
  return makeGroup(options.currentBranch, notes, options);
}

function makeGroup(
  scope: string,
  notes: readonly Note[],
  options: { currentBranch: string; sort: SortMode; now: Date },
): BranchGroup {
  const matching = sortNotes(
    notes.filter((note) => note.scope === scope),
    options.sort,
  );
  return {
    scope,
    title: scopeLabel(scope),
    count: matching.length,
    notes: matching.map((note) => toListItem(note, options.currentBranch, options.now)),
  };
}

function toListItem(note: Note, currentBranch: string, now: Date): NoteListItem {
  const item: NoteListItem = {
    id: note.id,
    title: firstLine(note.text, 180),
    scope: note.scope,
    priority: note.priority,
    priorityLabel: note.priority === 'none' ? null : priorityLabel(note.priority, true),
    relativeTime: formatRelativeTime(note.createdAt, now),
    moveTargets: moveTargets(note.scope, currentBranch),
    createdAt: note.createdAt,
  };
  if (note.tag) {
    item.tag = note.tag;
  }
  const label = reminderLabel(note.reminder, now);
  if (label) {
    item.reminderLabel = label;
  }
  return item;
}

function moveTargets(scope: string, currentBranch: string): MoveTarget[] {
  const targets: MoveTarget[] = [];
  if (scope !== UNCLASSIFIED) {
    targets.push({ id: UNCLASSIFIED, label: 'Unclassified' });
  }
  if (currentBranch !== UNCLASSIFIED && scope !== currentBranch) {
    targets.push({ id: currentBranch, label: currentBranch });
  }
  return targets;
}

function compareNotes(a: Note, b: Note, sort: SortMode): number {
  if (sort === 'priority') {
    const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rank !== 0) {
      return rank;
    }
  }
  const created = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  if (created !== 0) {
    return created;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function uniqueTags(notes: readonly Note[]): string[] {
  return [...new Set(notes.map((note) => note.tag).filter((tag): tag is string => Boolean(tag)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

import { INTERVALS, PRIORITIES } from '../constants';
import type { SidebarModel } from '../store/grouping';
import type { IntervalId, Priority, ScopeFilter, SortMode } from '../types';

export interface QuickNoteScopeOption {
  id: string;
  label: string;
}

export interface DraftPayload {
  text: string;
  scope: string;
  priority: Priority;
  tag: string | null;
  remind: boolean;
  interval: IntervalId;
  customMinutes: number | null;
  remindDate: string | null;
  remindTime: string | null;
}

export interface QuickNoteState {
  revision: number;
  editing: boolean;
  completed: boolean;
  text: string;
  scope: string;
  priority: Priority;
  tag: string | null;
  remind: boolean;
  interval: IntervalId;
  customMinutes: number;
  remindDate: string;
  remindTime: string;
  todayDate: string;
  scopes: QuickNoteScopeOption[];
  tags: string[];
  returnFile: string | null;
  saveHint: string;
}

export type QuickNoteToHost =
  | { type: 'ready' }
  | { type: 'save'; draft: DraftPayload }
  | { type: 'cancel'; draft: DraftPayload }
  | { type: 'draft'; draft: DraftPayload }
  | { type: 'markDone'; draft: DraftPayload }
  | { type: 'reopen'; draft: DraftPayload };

export interface SidebarViewState {
  model: SidebarModel;
  expanded: string[];
  captureHint: string;
}

export type SidebarToHost =
  | { type: 'ready' }
  | { type: 'capture' }
  | { type: 'filter'; scope: ScopeFilter }
  | { type: 'tag'; tag: string | null }
  | { type: 'sort'; sort: SortMode }
  | { type: 'toggleBranch'; scope: string }
  | { type: 'open'; id: string }
  | { type: 'done'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'snooze'; id: string; minutes: 30 | 60 }
  | { type: 'move'; id: string; scope: string }
  | { type: 'priority'; id: string; priority: Priority };

const PRIORITY_SET = new Set<string>(PRIORITIES);
const INTERVAL_SET = new Set<string>(INTERVALS.map((item) => item.id));

export function parseQuickNoteMessage(value: unknown): QuickNoteToHost | null {
  const message = record(value);
  if (!message || typeof message.type !== 'string') {
    return null;
  }
  if (message.type === 'ready') {
    return { type: 'ready' };
  }
  if (
    message.type === 'save' ||
    message.type === 'cancel' ||
    message.type === 'draft' ||
    message.type === 'markDone' ||
    message.type === 'reopen'
  ) {
    const draft = parseDraft(message.draft);
    if (!draft) {
      return null;
    }
    return { type: message.type, draft };
  }
  return null;
}

export function parseSidebarMessage(value: unknown): SidebarToHost | null {
  const message = record(value);
  if (!message || typeof message.type !== 'string') {
    return null;
  }
  switch (message.type) {
    case 'ready':
    case 'capture':
      return { type: message.type };
    case 'filter':
      if (message.scope === 'all' || message.scope === 'branch' || message.scope === 'unclassified') {
        return { type: 'filter', scope: message.scope };
      }
      return null;
    case 'tag':
      if (message.tag === null || typeof message.tag === 'string') {
        return { type: 'tag', tag: message.tag };
      }
      return null;
    case 'sort':
      if (message.sort === 'priority' || message.sort === 'recency') {
        return { type: 'sort', sort: message.sort };
      }
      return null;
    case 'toggleBranch':
      if (typeof message.scope === 'string') {
        return { type: 'toggleBranch', scope: message.scope };
      }
      return null;
    case 'open':
    case 'done':
    case 'delete':
      if (typeof message.id === 'string') {
        return { type: message.type, id: message.id };
      }
      return null;
    case 'snooze':
      if (typeof message.id === 'string' && (message.minutes === 30 || message.minutes === 60)) {
        return { type: 'snooze', id: message.id, minutes: message.minutes };
      }
      return null;
    case 'move':
      if (typeof message.id === 'string' && typeof message.scope === 'string') {
        return { type: 'move', id: message.id, scope: message.scope };
      }
      return null;
    case 'priority':
      if (typeof message.id === 'string' && typeof message.priority === 'string' && PRIORITY_SET.has(message.priority)) {
        return { type: 'priority', id: message.id, priority: message.priority as Priority };
      }
      return null;
    default:
      return null;
  }
}

function parseDraft(value: unknown): DraftPayload | null {
  const draft = record(value);
  if (!draft) {
    return null;
  }
  if (typeof draft.text !== 'string' || typeof draft.scope !== 'string') {
    return null;
  }
  if (typeof draft.priority !== 'string' || !PRIORITY_SET.has(draft.priority)) {
    return null;
  }
  if (typeof draft.interval !== 'string' || !INTERVAL_SET.has(draft.interval)) {
    return null;
  }
  if (typeof draft.remind !== 'boolean') {
    return null;
  }
  if (!(draft.tag === null || typeof draft.tag === 'string')) {
    return null;
  }
  return {
    text: draft.text,
    scope: draft.scope,
    priority: draft.priority as Priority,
    tag: draft.tag,
    remind: draft.remind,
    interval: draft.interval as IntervalId,
    customMinutes: readCustomMinutes(draft.customMinutes),
    remindDate: typeof draft.remindDate === 'string' ? draft.remindDate : null,
    remindTime: typeof draft.remindTime === 'string' ? draft.remindTime : null,
  };
}

function readCustomMinutes(value: unknown): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  }
  return null;
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  return null;
}

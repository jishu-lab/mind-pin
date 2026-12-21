import type { IntervalId, Priority } from './types';

export const UNCLASSIFIED = 'unclassified';

export const DOCUMENT_VERSION = 1;

export const COMMANDS = {
  openQuickNote: 'pingnotes.openQuickNote',
  focusNotes: 'pingnotes.focusNotes',
  focusNotesView: 'pingnotes.notes.focus',
} as const;

export const VIEWS = {
  sidebarNotes: 'pingnotes.notes',
  quickNotePanel: 'pingnotes.quickNote',
  statusBarItem: 'pingnotes.notes',
} as const;

export const STORAGE_KEYS = {
  sidebarUi: 'pingnotes.sidebar',
} as const;

export const PRIORITIES: readonly Priority[] = ['none', 'low', 'medium', 'high'];

export const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export const PRIORITY_COMPACT: Record<Priority, string> = {
  none: 'None',
  low: 'Low',
  medium: 'Med',
  high: 'High',
};

export interface IntervalSpec {
  id: IntervalId;
  label: string;
  short: string;
  kind: 'every' | 'once';
  minutes?: number;
}

export const INTERVALS: readonly IntervalSpec[] = [
  { id: '1min', label: 'Every 1 min', short: '1m', kind: 'every', minutes: 1 },
  { id: '5min', label: 'Every 5 min', short: '5m', kind: 'every', minutes: 5 },
  { id: '15min', label: 'Every 15 min', short: '15m', kind: 'every', minutes: 15 },
  { id: '30min', label: 'Every 30 min', short: '30m', kind: 'every', minutes: 30 },
  { id: '1h', label: 'Every 1 hour', short: '1h', kind: 'every', minutes: 60 },
  { id: '2h', label: 'Every 2 hours', short: '2h', kind: 'every', minutes: 120 },
  { id: 'tomorrow', label: 'Tomorrow', short: 'Tomorrow', kind: 'once' },
  { id: 'custom', label: 'Custom…', short: 'Custom', kind: 'every' },
  { id: 'date', label: 'Pick a date…', short: 'Date', kind: 'once' },
];

export const DEFAULT_DATE_TIME = '09:00';

export const MIN_REMINDER_MINUTES = 1;

export const MAX_REMINDER_MINUTES = 10_080;

export const DEFAULT_CUSTOM_MINUTES = 10;

export const BRANCH_TOAST_COOLDOWN_MS = 90_000;

export const MAX_TOAST_LINES = 2;

export const NOTE_LINE_LIMIT = 120;

/** Node timers overflow above this delay and fire immediately. */
export const MAX_TIMER_MS = 2_147_483_647;

export const REMINDER_SAFETY_POLL_MS = 15_000;

const INTERVAL_IDS = new Set<string>(INTERVALS.map((item) => item.id));

export function isIntervalId(value: unknown): value is IntervalId {
  return typeof value === 'string' && INTERVAL_IDS.has(value);
}

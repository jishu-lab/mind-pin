import type { IntervalId, Priority } from './types';

export const UNCLASSIFIED = 'unclassified';

export const DOCUMENT_VERSION = 1;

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
  { id: '30min', label: 'Every 30 min', short: '30m', kind: 'every', minutes: 30 },
  { id: '1h', label: 'Every 1 hour', short: '1h', kind: 'every', minutes: 60 },
  { id: '2h', label: 'Every 2 hours', short: '2h', kind: 'every', minutes: 120 },
  { id: 'tomorrow', label: 'Tomorrow', short: 'Tomorrow', kind: 'once' },
];

export const BRANCH_TOAST_COOLDOWN_MS = 90_000;

export const MAX_TOAST_LINES = 2;

export const NOTE_LINE_LIMIT = 120;

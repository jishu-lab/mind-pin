export type Priority = 'none' | 'low' | 'medium' | 'high';

export type IntervalId = '1min' | '5min' | '15min' | '30min' | '1h' | '2h' | 'tomorrow' | 'custom' | 'date';

export type ScopeFilter = 'all' | 'branch' | 'unclassified';

export type SortMode = 'priority' | 'recency';

export interface NoteReminder {
  kind: 'every' | 'once';
  everyMinutes?: number;
  nextAt: string;
}

export interface Note {
  id: string;
  text: string;
  scope: string;
  priority: Priority;
  tag?: string;
  reminder: NoteReminder | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  snoozedUntil: string | null;
}

export interface NoteDraft {
  text: string;
  scope: string;
  priority: Priority;
  tag?: string;
  remind: boolean;
  interval: IntervalId;
  customMinutes?: number;
  remindDate?: string;
  remindTime?: string;
  updatedAt: string;
}

export interface NoteDocument {
  version: 1;
  notes: Note[];
  draft?: NoteDraft | null;
}

export interface NoteInput {
  text: string;
  scope: string;
  priority: Priority;
  tag?: string | null;
  remind: boolean;
  interval: IntervalId;
  customMinutes?: number | null;
  remindDate?: string | null;
  remindTime?: string | null;
}

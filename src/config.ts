import { DEFAULT_CUSTOM_MINUTES, INTERVALS } from './constants';
import { customMinutesOrDefault } from './reminders/interval';
import type { IntervalId } from './types';

export interface PingNotesConfig {
  remindersEnabled: boolean;
  showNoteText: boolean;
  defaultInterval: IntervalId;
  customMinutes: number;
  onWorkspaceOpen: boolean;
  onBranchSwitch: boolean;
  reminderSound: boolean;
  highPriorityAccent: boolean;
}

export const DEFAULT_CONFIG: PingNotesConfig = {
  remindersEnabled: true,
  showNoteText: true,
  defaultInterval: '30min',
  customMinutes: DEFAULT_CUSTOM_MINUTES,
  onWorkspaceOpen: true,
  onBranchSwitch: true,
  reminderSound: true,
  highPriorityAccent: true,
};

const INTERVAL_IDS = new Set<string>(INTERVALS.map((item) => item.id));

export function isIntervalId(value: unknown): value is IntervalId {
  return typeof value === 'string' && INTERVAL_IDS.has(value);
}

export function readConfig(get: (section: string) => unknown): PingNotesConfig {
  const reminders = objectSection(get('pingnotes.reminders'));
  const statusBar = objectSection(get('pingnotes.statusBar'));
  const interval = reminders.defaultInterval;
  return {
    remindersEnabled: booleanOr(reminders.enabled, DEFAULT_CONFIG.remindersEnabled),
    showNoteText: booleanOr(reminders.showNoteText, DEFAULT_CONFIG.showNoteText),
    defaultInterval: isIntervalId(interval) ? interval : DEFAULT_CONFIG.defaultInterval,
    customMinutes: customMinutesOrDefault(reminders.customMinutes, DEFAULT_CONFIG.customMinutes),
    onWorkspaceOpen: booleanOr(reminders.onWorkspaceOpen, DEFAULT_CONFIG.onWorkspaceOpen),
    onBranchSwitch: booleanOr(reminders.onBranchSwitch, DEFAULT_CONFIG.onBranchSwitch),
    reminderSound: booleanOr(reminders.sound, DEFAULT_CONFIG.reminderSound),
    highPriorityAccent: booleanOr(statusBar.showHighPriorityAccent, DEFAULT_CONFIG.highPriorityAccent),
  };
}

function objectSection(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  return {};
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

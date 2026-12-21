import { DEFAULT_CUSTOM_MINUTES, isIntervalId } from './constants';
import { customMinutesOrDefault } from './reminders/interval';
import type { IntervalId } from './types';

export { isIntervalId };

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

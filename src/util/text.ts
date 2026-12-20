import { PRIORITIES, PRIORITY_LABEL, UNCLASSIFIED } from '../constants';
import type { Priority } from '../types';

export function normalizeText(text: string): string | null {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  return normalized.length > 0 ? normalized : null;
}

export function normalizeTag(tag: string | null | undefined): string | undefined {
  if (!tag) {
    return undefined;
  }
  let value = tag.replace(/\s+/g, ' ').trim();
  if (value.startsWith('#')) {
    value = value.slice(1).trim();
  }
  if (!value || value.toLowerCase() === 'none') {
    return undefined;
  }
  return value.slice(0, 40);
}

export function normalizeScope(scope: string | null | undefined): string {
  const value = (scope ?? '').trim();
  if (!value || value.toLowerCase() === UNCLASSIFIED) {
    return UNCLASSIFIED;
  }
  return value;
}

export function normalizePriority(value: unknown): Priority {
  return PRIORITIES.includes(value as Priority) ? (value as Priority) : 'none';
}

export function scopeLabel(scope: string): string {
  return scope === UNCLASSIFIED ? 'Unclassified' : scope;
}

export function priorityLabel(priority: Priority, compact = false): string {
  if (!compact) {
    return PRIORITY_LABEL[priority];
  }
  if (priority === 'medium') {
    return 'Med';
  }
  return PRIORITY_LABEL[priority];
}

export function firstLine(text: string, max = 140): string {
  const line = text.split('\n')[0]?.trim() ?? '';
  if (line.length <= max) {
    return line;
  }
  return `${line.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

export function formatRelativeTime(iso: string, now: Date): string {
  const then = new Date(iso);
  const diff = now.getTime() - then.getTime();
  if (!Number.isFinite(diff) || diff < 60_000) {
    return 'Just now';
  }
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(now) - day(then)) / 86_400_000);
  if (days <= 0) {
    const minutes = Math.floor(diff / 60_000);
    if (minutes < 60) {
      return `${minutes}m ago`;
    }
    return `${Math.floor(minutes / 60)}h ago`;
  }
  if (days === 1) {
    return 'Yesterday';
  }
  return `${days}d ago`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

import type { Priority } from '../types';

export type ToastSeverity = 'error' | 'warning' | 'info';

export interface ToastNotifyOptions {
  severity: ToastSeverity;
  /** Reminder toasts stay non-blocking. */
  modal: false;
}

/** Map note priority to the VS Code toast kind used for that reminder. */
export function toastSeverityForPriority(priority: Priority | undefined | null): ToastSeverity {
  if (priority === 'high') {
    return 'error';
  }
  if (priority === 'medium') {
    return 'warning';
  }
  return 'info';
}

export function toastNotifyOptions(priority: Priority | undefined | null): ToastNotifyOptions {
  return {
    severity: toastSeverityForPriority(priority),
    modal: false,
  };
}

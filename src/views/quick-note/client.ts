import { INTERVALS, PRIORITIES, PRIORITY_LABEL, UNCLASSIFIED } from '../../constants';
import type { IntervalId, Priority } from '../../types';
import { ICON, svgIcon } from '../dom';
import type { DraftPayload, QuickNoteState, QuickNoteToHost } from '../messages';

const ADD_TAG = '__add__';

function vscodeApi() {
  if (typeof acquireVsCodeApi === 'function') {
    return acquireVsCodeApi();
  }
  return {
    postMessage(_message: unknown) {
      return undefined;
    },
    getState() {
      return undefined;
    },
    setState(_state: unknown) {
      return undefined;
    },
  };
}

function boot(): void {
  const vscode = vscodeApi();
  const text = required<HTMLTextAreaElement>('text');
  const scope = required<HTMLSelectElement>('scope');
  const priority = required<HTMLSelectElement>('priority');
  const tag = required<HTMLSelectElement>('tag');
  const tagInput = required<HTMLInputElement>('tag-input');
  const tagWrap = required<HTMLElement>('tag-wrap');
  const remind = required<HTMLInputElement>('remind');
  const interval = required<HTMLSelectElement>('interval');
  const customWrap = required<HTMLElement>('custom-interval');
  const customMinutes = required<HTMLInputElement>('custom-minutes');
  const dateWrap = required<HTMLElement>('date-interval');
  const remindDate = required<HTMLInputElement>('remind-date');
  const remindTime = required<HTMLInputElement>('remind-time');
  const validation = required<HTMLElement>('validation');
  const returnLine = required<HTMLElement>('return-line');
  const saveHint = required<HTMLElement>('save-hint');
  const priorityDot = required<HTMLElement>('priority-dot');
  const scopeWrap = required<HTMLElement>('scope-wrap');
  const markDoneButton = required<HTMLButtonElement>('mark-done');
  const reopenButton = required<HTMLButtonElement>('reopen');

  let state = readState();
  let addingTag = false;
  let draftTimer = 0;

  const post = (message: QuickNoteToHost) => vscode.postMessage(message);

  const payload = (): DraftPayload => {
    const chosen = addingTag ? tagInput.value : tag.value;
    return {
      text: text.value,
      scope: scope.value,
      priority: priority.value as Priority,
      tag: chosen && chosen !== ADD_TAG ? chosen : null,
      remind: remind.checked,
      interval: interval.value as IntervalId,
      customMinutes: readMinutes(customMinutes.value),
      remindDate: remindDate.value || null,
      remindTime: remindTime.value || null,
    };
  };

  const scheduleDraft = () => {
    if (state.editing) {
      return;
    }
    window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(() => post({ type: 'draft', draft: payload() }), 200);
  };

  const showValidation = (message: string) => {
    validation.textContent = message;
    text.setAttribute('aria-invalid', message ? 'true' : 'false');
  };

  const syncPriority = () => {
    priorityDot.className = `adornment dot ${priority.value}`;
    scopeClass(priority.parentElement, priority.value !== 'none');
  };

  const syncScope = () => {
    scopeClass(scopeWrap, scope.value !== UNCLASSIFIED);
  };

  const commitTag = () => {
    const label = tagInput.value.replace(/\s+/g, ' ').trim().replace(/^#/, '').trim();
    addingTag = false;
    tagInput.hidden = true;
    tagWrap.hidden = false;
    if (label && !state.tags.includes(label)) {
      state = { ...state, tags: [...state.tags, label].sort((a, b) => a.localeCompare(b)) };
    }
    fillTags(state, label);
    scheduleDraft();
    tag.focus();
  };

  const beginAddTag = () => {
    addingTag = true;
    tagWrap.hidden = true;
    tagInput.hidden = false;
    tagInput.value = '';
    tagInput.focus();
  };

  const apply = (next: QuickNoteState) => {
    state = next;
    addingTag = false;
    tagInput.hidden = true;
    tagWrap.hidden = false;
    text.value = next.text;
    fillSelect(scope, next.scopes.map((item) => ({ value: item.id, label: item.label })), next.scope);
    fillSelect(
      priority,
      PRIORITIES.map((id) => ({ value: id, label: PRIORITY_LABEL[id] })),
      next.priority,
    );
    fillTags(next, next.tag ?? '');
    remind.checked = next.remind;
    fillSelect(
      interval,
      INTERVALS.map((item) => ({ value: item.id, label: item.label })),
      next.interval,
    );
    customMinutes.value = String(next.customMinutes);
    remindDate.min = next.todayDate;
    remindDate.value = next.remindDate;
    remindTime.value = next.remindTime;
    syncCustom();
    syncDate();
    saveHint.textContent = next.saveHint;
    returnLine.textContent = next.returnFile
      ? `Esc to close · returns right back to ${next.returnFile}`
      : 'Esc to close · returns right back to the editor';
    syncPriority();
    syncScope();
    syncCompletionButtons(next);
    showValidation('');
    text.focus();
  };

  const save = () => {
    const draft = payload();
    if (!draft.text.trim()) {
      showValidation('Write a few words before saving.');
      text.focus();
      return;
    }
    if (draft.remind && draft.interval === 'custom' && !validCustomMinutes(draft.customMinutes)) {
      showValidation('Enter a whole number of minutes from 1 to 10080.');
      customMinutes.focus();
      return;
    }
    if (draft.remind && draft.interval === 'date' && !validPickedDateTime(draft, state)) {
      showValidation(dateValidationMessage(draft));
      remindDate.focus();
      return;
    }
    window.clearTimeout(draftTimer);
    post({ type: 'save', draft });
  };

  const cancel = () => {
    window.clearTimeout(draftTimer);
    post({ type: 'cancel', draft: payload() });
  };

  const finishExisting = (type: 'markDone' | 'reopen') => {
    const draft = payload();
    if (!draft.text.trim()) {
      showValidation('Write a few words before saving.');
      text.focus();
      return;
    }
    if (draft.remind && draft.interval === 'custom' && !validCustomMinutes(draft.customMinutes)) {
      showValidation('Enter a whole number of minutes from 1 to 10080.');
      customMinutes.focus();
      return;
    }
    if (draft.remind && draft.interval === 'date' && !validPickedDateTime(draft, state)) {
      showValidation(dateValidationMessage(draft));
      remindDate.focus();
      return;
    }
    window.clearTimeout(draftTimer);
    post({ type, draft });
  };

  text.addEventListener('input', () => {
    showValidation('');
    scheduleDraft();
  });
  scope.addEventListener('change', () => {
    syncScope();
    scheduleDraft();
  });
  priority.addEventListener('change', () => {
    syncPriority();
    scheduleDraft();
  });
  tag.addEventListener('change', () => {
    if (tag.value === ADD_TAG) {
      beginAddTag();
      return;
    }
    scheduleDraft();
  });
  tagInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      commitTag();
    }
  });
  tagInput.addEventListener('blur', () => {
    if (addingTag) {
      commitTag();
    }
  });
  remind.addEventListener('change', () => {
    syncDate();
    scheduleDraft();
  });
  interval.addEventListener('change', () => {
    syncCustom();
    syncDate();
    scheduleDraft();
    if (interval.value === 'custom') {
      customMinutes.focus();
    }
    if (interval.value === 'date') {
      remindDate.focus();
    }
  });
  customMinutes.addEventListener('input', scheduleDraft);
  remindDate.addEventListener('change', scheduleDraft);
  remindTime.addEventListener('change', scheduleDraft);
  required<HTMLButtonElement>('save').addEventListener('click', save);
  required<HTMLButtonElement>('cancel').addEventListener('click', cancel);
  markDoneButton.addEventListener('click', () => finishExisting('markDone'));
  reopenButton.addEventListener('click', () => finishExisting('reopen'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
  });
  window.addEventListener('message', (event: MessageEvent) => {
    const message = event.data as { type?: string; state?: QuickNoteState; message?: string };
    if (message?.type === 'invalid' && typeof message.message === 'string') {
      showValidation(message.message);
      text.focus();
      return;
    }
    if (message?.type === 'state' && message.state && message.state.revision !== state.revision) {
      apply(message.state);
    }
  });

  function syncCustom(): void {
    customWrap.hidden = interval.value !== 'custom';
  }

  function syncDate(): void {
    dateWrap.hidden = !(remind.checked && interval.value === 'date');
  }

  function syncCompletionButtons(next: QuickNoteState): void {
    markDoneButton.hidden = !(next.editing && !next.completed);
    reopenButton.hidden = !(next.editing && next.completed);
  }

  apply(state);
  post({ type: 'ready' });
}

function fillTags(state: QuickNoteState, selected: string): void {
  const tag = required<HTMLSelectElement>('tag');
  const options = [
    { value: '', label: 'None' },
    ...state.tags.map((item) => ({ value: item, label: item })),
    { value: ADD_TAG, label: 'Add tag…' },
  ];
  fillSelect(tag, options, selected);
}

function fillSelect(select: HTMLSelectElement, options: { value: string; label: string }[], value: string): void {
  select.replaceChildren();
  for (const option of options) {
    const node = document.createElement('option');
    node.value = option.value;
    node.textContent = option.label;
    select.append(node);
  }
  select.value = options.some((option) => option.value === value) ? value : (options[0]?.value ?? '');
}

function scopeClass(node: HTMLElement | null, on: boolean): void {
  node?.classList.toggle('has-adornment', on);
}

function readState(): QuickNoteState {
  return window.__PINGNOTES_STATE__ as QuickNoteState;
}

function required<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing #${id}`);
  }
  return node as T;
}

function readMinutes(value: string): number | null {
  if (!value.trim()) {
    return null;
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function validCustomMinutes(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= 10080;
}

function validPickedDateTime(draft: DraftPayload, state: QuickNoteState): boolean {
  if (!draft.remindDate || !draft.remindTime) {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.remindDate) || !/^\d{2}:\d{2}$/.test(draft.remindTime)) {
    return false;
  }
  const picked = localDateTime(draft.remindDate, draft.remindTime);
  if (!picked) {
    return false;
  }
  if (picked.getTime() > Date.now()) {
    return true;
  }
  return state.editing && draft.remindDate === state.remindDate && draft.remindTime === state.remindTime;
}

function dateValidationMessage(draft: DraftPayload): string {
  if (!draft.remindDate || !draft.remindTime) {
    return 'Pick a date and time for the reminder.';
  }
  return 'Pick a future date and time.';
}

function localDateTime(dateValue: string, timeValue: string): Date | null {
  const [year, month, day] = dateValue.split('-').map((part) => Number(part));
  const [hours, minutes] = timeValue.split(':').map((part) => Number(part));
  const next = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    next.getFullYear() !== year ||
    next.getMonth() !== month - 1 ||
    next.getDate() !== day ||
    next.getHours() !== hours ||
    next.getMinutes() !== minutes
  ) {
    return null;
  }
  return next;
}

const scopeIcon = document.getElementById('scope-icon');
if (scopeIcon && scopeIcon.childElementCount === 0) {
  scopeIcon.append(svgIcon(ICON.branch, 12));
}

boot();

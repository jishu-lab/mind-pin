import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNCLASSIFIED } from '../src/constants';
import type { Note } from '../src/types';
import { safeJsonForScript } from '../src/util/json';
import {
  parseHostToQuickNote,
  parseHostToSidebar,
  parseQuickNoteMessage,
  parseQuickNotePersistedState,
  parseSidebarMessage,
} from '../src/views/messages';
import { validateNoteInput } from '../src/util/validation';
import { renderQuickNoteHtml } from '../src/views/quick-note/document';
import {
  buildQuickNoteState,
  createReminderToggleState,
  intervalOptionsForRemind,
  quickNoteCompletionControl,
  resolveVisibleInterval,
  selectIntervalControl,
  toggleRemindControl,
} from '../src/views/quick-note/state';
import { renderSidebarHtml } from '../src/views/sidebar/document';
import { dueReminderBackground, dueStatusBarPresentation, statusBarPresentation } from '../src/views/status-text';
import { buildSidebar } from '../src/views/sidebar/grouping';
import { buildReminder } from '../src/reminders/interval';
import { applySidebarMessage, defaultSidebarUi, sidebarModelFor, visibleNoteTitles } from '../src/views/sidebar/session';

test('quick note defaults to the current branch and restores a draft or an existing note', () => {
  const fresh = buildQuickNoteState({
    revision: 1,
    note: null,
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: 'auth.service.ts',
    isMac: false,
  });
  assert.equal(fresh.text, '');
  assert.equal(fresh.scope, 'feat/auth-flow');
  assert.equal(fresh.priority, 'none');
  assert.equal(fresh.remind, true);
  assert.equal(fresh.interval, '30min');
  assert.equal(fresh.saveHint, 'Ctrl+Enter');
  assert.equal(fresh.editing, false);
  assert.equal(fresh.completed, false);
  assert.equal(quickNoteCompletionControl(fresh), null);
  assert.deepEqual(fresh.scopes.map((scope) => scope.id), ['feat/auth-flow', UNCLASSIFIED]);

  const detached = buildQuickNoteState({
    revision: 1,
    note: null,
    draft: null,
    currentBranch: UNCLASSIFIED,
    notes: [],
    defaultInterval: '2h',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: true,
  });
  assert.equal(detached.scope, UNCLASSIFIED);
  assert.equal(detached.interval, '2h');
  assert.equal(detached.saveHint, 'Cmd+Enter');

  const draft = buildQuickNoteState({
    revision: 2,
    note: null,
    draft: {
      text: 'Hold this thought',
      scope: UNCLASSIFIED,
      priority: 'low',
      tag: 'API',
      remind: true,
      interval: 'tomorrow',
      updatedAt: '2026-12-18T17:00:00.000Z',
    },
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: 'auth.service.ts',
    isMac: false,
  });
  assert.equal(draft.text, 'Hold this thought');
  assert.equal(draft.editing, false);
  assert.equal(draft.interval, 'tomorrow');
  assert.equal(draft.tag, 'API');

  const existing = sampleNote();
  const editing = buildQuickNoteState({
    revision: 3,
    note: existing,
    draft: draftFromNowhere(),
    currentBranch: 'main',
    notes: [existing, sampleNote({ id: 'other', scope: 'fix/cart-totals', tag: 'UX' })],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: 'auth.service.ts',
    isMac: false,
  });
  assert.equal(editing.editing, true);
  assert.equal(editing.completed, false);
  assert.equal(quickNoteCompletionControl(editing), 'markDone');
  assert.equal(editing.scope, 'feat/auth-flow');
  assert.equal(editing.priority, 'high');
  assert.equal(editing.remind, true);
  assert.equal(editing.interval, '1h');

  const silent = buildQuickNoteState({
    revision: 4,
    note: sampleNote({ reminder: null }),
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  assert.equal(silent.remind, false);
  assert.deepEqual(editing.scopes.map((scope) => scope.id), ['main', UNCLASSIFIED, 'feat/auth-flow', 'fix/cart-totals']);
  assert.deepEqual(editing.tags, ['Billing', 'UX']);

  const done = buildQuickNoteState({
    revision: 5,
    note: sampleNote({ completedAt: '2026-12-18T18:00:00.000Z' }),
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  assert.equal(done.editing, true);
  assert.equal(done.completed, true);
  assert.equal(quickNoteCompletionControl(done), 'reopen');
});

test('editing a date-scheduled note preselects Pick a date with the local date and time', () => {
  const now = new Date(2026, 11, 20, 11, 0, 0);
  const reminder = buildReminder('date', now, null, { remindDate: '2026-12-24', remindTime: '14:30' });
  const note = sampleNote({ reminder });
  const state = buildQuickNoteState({
    revision: 6,
    note,
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [note],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
    now,
  });
  assert.equal(state.editing, true);
  assert.equal(state.remind, true);
  assert.equal(state.interval, 'date');
  assert.equal(state.remindDate, '2026-12-24');
  assert.equal(state.remindTime, '14:30');
  assert.equal(state.todayDate, '2026-12-20');

  const draftState = buildQuickNoteState({
    revision: 7,
    note: null,
    draft: {
      text: 'Hold the date',
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: true,
      interval: 'date',
      remindDate: '2026-12-26',
      remindTime: '08:15',
      updatedAt: '2026-12-20T11:00:00.000Z',
    },
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
    now,
  });
  assert.equal(draftState.interval, 'date');
  assert.equal(draftState.remindDate, '2026-12-26');
  assert.equal(draftState.remindTime, '08:15');
});

test('date picker controls stay hidden until Pick a date is selected', () => {
  const now = new Date(2026, 11, 20, 11, 0, 0);
  const hidden = renderQuickNoteHtml({
    nonce: 'n',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state: buildQuickNoteState({
      revision: 1,
      note: null,
      draft: null,
      currentBranch: 'feat/auth-flow',
      notes: [],
      defaultInterval: '30min',
      defaultCustomMinutes: 10,
      returnFile: null,
      isMac: false,
      now,
    }),
  });
  assert.match(hidden, /id="date-interval" hidden/);
  assert.match(hidden, /id="remind-date" type="date" min="2026-12-20"/);
  assert.match(hidden, /id="remind-time" type="time" value="09:00"/);
  assert.match(hidden, /--vscode-input-background/);
  assert.match(hidden, /color-scheme: inherit/);

  const visible = renderQuickNoteHtml({
    nonce: 'n',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state: buildQuickNoteState({
      revision: 2,
      note: sampleNote({
        reminder: buildReminder('date', now, null, { remindDate: '2026-12-24', remindTime: '09:00' }),
      }),
      draft: null,
      currentBranch: 'feat/auth-flow',
      notes: [],
      defaultInterval: '30min',
      defaultCustomMinutes: 10,
      returnFile: null,
      isMac: false,
      now,
    }),
  });
  assert.match(visible, /id="date-interval">/);
  assert.equal(visible.includes('id="date-interval" hidden'), false);
  assert.match(visible, /value="2026-12-24"/);
});

test('Pick a date option is hidden when Remind me is unchecked', () => {
  assert.equal(intervalOptionsForRemind(true).some((item) => item.id === 'date'), true);
  assert.equal(intervalOptionsForRemind(false).some((item) => item.id === 'date'), false);

  assert.equal(resolveVisibleInterval('date', true, '1h'), 'date');
  assert.equal(resolveVisibleInterval('date', false, '1h'), '1h');
  assert.equal(resolveVisibleInterval('date', false, 'date'), '30min');
  assert.equal(resolveVisibleInterval('15min', false, '1h'), '15min');

  const unremindedNote = buildQuickNoteState({
    revision: 1,
    note: sampleNote({ reminder: null }),
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: 'date',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  assert.equal(unremindedNote.remind, false);
  assert.equal(unremindedNote.interval, '30min');

  const unremindedDraft = buildQuickNoteState({
    revision: 2,
    note: null,
    draft: {
      text: 'No reminder needed',
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: false,
      interval: 'date',
      remindDate: '2026-12-24',
      remindTime: '14:30',
      updatedAt: '2026-12-20T11:00:00.000Z',
    },
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '1h',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  assert.equal(unremindedDraft.remind, false);
  assert.equal(unremindedDraft.interval, '1h');
  assert.equal(unremindedDraft.preferredInterval, 'date');
});

test('toggling Remind me off and back on preserves Pick a date and its date/time', () => {
  const initial = createReminderToggleState({
    remind: true,
    interval: 'date',
    fallbackInterval: '1h',
    remindDate: '2026-12-28',
    remindTime: '14:30',
  });
  assert.equal(initial.visibleInterval, 'date');

  const unchecked = toggleRemindControl(initial, false);
  assert.equal(unchecked.remind, false);
  assert.equal(unchecked.visibleInterval, '1h');
  assert.equal(unchecked.preferredInterval, 'date');
  assert.equal(unchecked.remindDate, '2026-12-28');
  assert.equal(unchecked.remindTime, '14:30');

  const rechecked = toggleRemindControl(unchecked, true);
  assert.equal(rechecked.remind, true);
  assert.equal(rechecked.visibleInterval, 'date');
  assert.equal(rechecked.preferredInterval, 'date');
  assert.equal(rechecked.remindDate, '2026-12-28');
  assert.equal(rechecked.remindTime, '14:30');

  const explicitlyChanged = toggleRemindControl(selectIntervalControl(unchecked, '15min'), true);
  assert.equal(explicitlyChanged.visibleInterval, '15min');
  assert.equal(explicitlyChanged.preferredInterval, '15min');

  const fromDraft = buildQuickNoteState({
    revision: 3,
    note: null,
    draft: {
      text: 'Reopened unreminded date draft',
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: false,
      interval: 'date',
      remindDate: '2026-12-29',
      remindTime: '16:45',
      updatedAt: '2026-12-20T11:00:00.000Z',
    },
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '1h',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  const restored = toggleRemindControl(
    createReminderToggleState({
      remind: fromDraft.remind,
      interval: fromDraft.interval,
      preferredInterval: fromDraft.preferredInterval,
      remindDate: fromDraft.remindDate,
      remindTime: fromDraft.remindTime,
    }),
    true,
  );
  assert.equal(restored.visibleInterval, 'date');
  assert.equal(restored.remindDate, '2026-12-29');
  assert.equal(restored.remindTime, '16:45');
});

test('sidebar reminder labels format future one-off dates', () => {
  const now = new Date(2026, 11, 20, 11, 0, 0);
  const notes = [
    sampleNote({
      id: 'tomorrow',
      reminder: buildReminder('tomorrow', now),
    }),
    sampleNote({
      id: 'morning',
      reminder: buildReminder('date', now, null, { remindDate: '2026-12-24', remindTime: '09:00' }),
    }),
    sampleNote({
      id: 'afternoon',
      reminder: buildReminder('date', now, null, { remindDate: '2026-12-24', remindTime: '14:30' }),
    }),
  ];
  const model = buildSidebar(notes, {
    currentBranch: 'feat/auth-flow',
    scopeFilter: 'all',
    tagFilter: null,
    sort: 'priority',
    now,
  });
  const labels = Object.fromEntries((model.pinned?.notes ?? []).map((note) => [note.id, note.reminderLabel]));
  assert.equal(labels.tomorrow, 'Tomorrow');
  assert.equal(labels.morning, 'Dec 24');
  assert.equal(labels.afternoon, 'Dec 24 14:30');
});

test('quick note footer shows Mark Done or Reopen only for an existing note', () => {
  const fresh = renderQuickNoteHtml({
    nonce: 'n',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state: buildQuickNoteState({
      revision: 1,
      note: null,
      draft: null,
      currentBranch: 'feat/auth-flow',
      notes: [],
      defaultInterval: '30min',
      defaultCustomMinutes: 10,
      returnFile: null,
      isMac: false,
    }),
  });
  assert.match(fresh, /id="mark-done"[^>]*hidden[^>]*>Mark Done</);
  assert.match(fresh, /id="reopen"[^>]*hidden[^>]*>Reopen</);
  assert.match(fresh, /--vscode-button-secondaryBackground/);

  const openNote = sampleNote();
  const editingState = buildQuickNoteState({
    revision: 2,
    note: openNote,
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [openNote],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  const editing = renderQuickNoteHtml({
    nonce: 'n',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state: editingState,
  });
  assert.equal(quickNoteCompletionControl(editingState), 'markDone');
  assert.match(editing, /id="mark-done" class="secondary">Mark Done</);
  assert.match(editing, /id="reopen"[^>]*hidden[^>]*>Reopen</);

  const doneNote = sampleNote({ completedAt: '2026-12-18T18:10:00.000Z' });
  const viewingDoneState = buildQuickNoteState({
    revision: 3,
    note: doneNote,
    draft: null,
    currentBranch: 'feat/auth-flow',
    notes: [doneNote],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: null,
    isMac: false,
  });
  const viewingDone = renderQuickNoteHtml({
    nonce: 'n',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state: viewingDoneState,
  });
  assert.equal(quickNoteCompletionControl(viewingDoneState), 'reopen');
  assert.match(viewingDone, /id="mark-done"[^>]*hidden[^>]*>Mark Done</);
  assert.match(viewingDone, /id="reopen" class="secondary">Reopen</);
});

test('webview html uses a nonce CSP and escapes note text', () => {
  const attack = '</script><img src=x onerror=alert(1)>';
  const state = buildQuickNoteState({
    revision: 1,
    note: null,
    draft: {
      text: attack,
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: false,
      interval: '30min',
      updatedAt: '2026-12-18T17:00:00.000Z',
    },
    currentBranch: 'feat/auth-flow',
    notes: [],
    defaultInterval: '30min',
    defaultCustomMinutes: 10,
    returnFile: 'auth.service.ts',
    isMac: false,
  });
  const html = renderQuickNoteHtml({
    nonce: 'nonce-value',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/quick-note.js',
    state,
  });
  assert.match(html, /default-src 'none'/);
  assert.match(html, /style-src 'nonce-nonce-value'/);
  assert.match(html, /script-src 'nonce-nonce-value'/);
  assert.equal(html.includes('unsafe-inline'), false);
  assert.equal(html.includes(attack), false);
  assert.match(html, /\\u003c\/script>/);
  assert.match(html, /What's on your mind\?/);
  assert.match(html, /Nothing here is required/);
  assert.match(html, /id="custom-minutes"/);
  assert.match(html, /body\.vscode-dark/);
  assert.match(html, /--vscode-dropdown-listBackground/);
  assert.match(html, /color-scheme: dark/);

  const sidebar = renderSidebarHtml({
    nonce: 'side',
    cspSource: 'https://csp.test',
    scriptUri: 'https://csp.test/sidebar.js',
    state: {
      captureHint: 'Ctrl+Alt+N',
      expanded: [],
      model: buildSidebar([sampleNote({ text: attack })], {
        currentBranch: 'feat/auth-flow',
        scopeFilter: 'all',
        tagFilter: null,
        sort: 'priority',
        now: new Date('2026-12-18T18:00:00.000Z'),
      }),
    },
  });
  assert.equal(sidebar.includes(attack), false);
  assert.match(sidebar, /nonce-side/);
  assert.match(sidebar, /body\.vscode-light/);
  assert.match(sidebar, /--vscode-dropdown-background/);
  assert.match(sidebar, /--vscode-dropdown-foreground/);
  assert.match(sidebar, /--vscode-dropdown-border/);
  assert.match(safeJsonForScript({ text: attack }), /\\u003c/);
});

test('status bar count uses the warning treatment only when a high-priority note is open', () => {
  assert.deepEqual(statusBarPresentation(0, 0, true), {
    text: '$(note) 0 Notes',
    warning: false,
    tooltip: 'PingNotes — 0 open notes. Click to capture a note.',
    ariaLabel: 'PingNotes, 0 open notes',
  });
  assert.equal(statusBarPresentation(3, 0, true).warning, false);
  const high = statusBarPresentation(3, 1, true);
  assert.equal(high.text, '$(note) 3 Notes · 1 High');
  assert.equal(high.warning, true);
  assert.equal(statusBarPresentation(3, 1, false).warning, false);
  assert.equal(statusBarPresentation(3, 1, false).text, '$(note) 3 Notes');
});

test('due reminder status bar uses the due count and ThemeColor tokens', () => {
  assert.equal(dueStatusBarPresentation([]), undefined);
  assert.equal(dueReminderBackground([]), undefined);

  const oneLow = dueStatusBarPresentation([{ text: 'Write ADR for caching layer', priority: 'low' }]);
  assert.equal(oneLow?.text, '$(bell-dot) 1 PingNotes due');
  assert.equal(oneLow?.background, 'statusBarItem.warningBackground');
  assert.equal(oneLow?.command, 'pingnotes.focusNotes');
  assert.match(oneLow?.tooltip ?? '', /Write ADR for caching layer/);
  assert.match(oneLow?.tooltip ?? '', /Project Notes/);

  const mixed = dueStatusBarPresentation([
    { text: 'Ask Ravi if staging Redis TTL changed', priority: 'medium' },
    { text: 'No priority set', priority: 'none' },
  ]);
  assert.equal(mixed?.text, '$(bell-dot) 2 PingNotes due');
  assert.equal(mixed?.background, 'statusBarItem.warningBackground');
  assert.equal(dueReminderBackground(['medium', 'low', 'none']), 'statusBarItem.warningBackground');

  const high = dueStatusBarPresentation([
    { text: 'Check Stripe webhook retry timeout on 504s', priority: 'high' },
    { text: 'Ask Ravi if staging Redis TTL changed', priority: 'medium' },
  ]);
  assert.equal(high?.text, '$(bell-dot) 2 PingNotes due');
  assert.equal(high?.background, 'statusBarItem.errorBackground');
  assert.equal(dueReminderBackground(['high']), 'statusBarItem.errorBackground');
  assert.equal(dueReminderBackground(['low']), 'statusBarItem.warningBackground');
});

test('webview messages with unexpected shapes are ignored', () => {
  assert.equal(parseQuickNoteMessage({ type: 'save', draft: { text: 'Hi', scope: 'main', priority: 'low', tag: null, remind: false, interval: '30min' } })?.type, 'save');
  assert.equal(parseQuickNoteMessage({ type: 'save', draft: { text: 'Hi', scope: 'main', priority: 'low', tag: null, remind: true, interval: 'custom', customMinutes: 7 } })?.type, 'save');
  assert.equal(parseQuickNoteMessage({ type: 'save', draft: { text: 'Hi', scope: 'main', priority: 'low', tag: null, remind: true, interval: '1min' } })?.type, 'save');
  assert.equal(parseQuickNoteMessage({ type: 'save', draft: { text: 'Hi', priority: 'urgent' } }), null);
  assert.equal(parseQuickNoteMessage({ type: 'markDone', draft: { text: 'Hi', scope: 'main', priority: 'low', tag: null, remind: false, interval: '30min' } })?.type, 'markDone');
  assert.equal(parseQuickNoteMessage({ type: 'reopen', draft: { text: 'Hi', scope: 'main', priority: 'low', tag: null, remind: true, interval: '1h' } })?.type, 'reopen');
  assert.equal(parseQuickNoteMessage({ type: 'markDone' }), null);
  assert.deepEqual(parseSidebarMessage({ type: 'filter', scope: 'branch' }), { type: 'filter', scope: 'branch' });
  assert.equal(parseSidebarMessage({ type: 'filter', scope: 'remote' }), null);
  assert.deepEqual(parseSidebarMessage({ type: 'snooze', id: 'a', minutes: 30 }), { type: 'snooze', id: 'a', minutes: 30 });
  assert.equal(parseSidebarMessage({ type: 'snooze', id: 'a', minutes: 15 }), null);
  assert.equal(parseSidebarMessage(null), null);
  assert.deepEqual(parseSidebarMessage({ type: 'filter', scope: 'branch' }), { type: 'filter', scope: 'branch' });
  assert.deepEqual(parseSidebarMessage({ type: 'tag', tag: 'Mind pin' }), { type: 'tag', tag: 'Mind pin' });
  assert.deepEqual(parseHostToQuickNote({ type: 'invalid', message: 'Bad input' }), { type: 'invalid', message: 'Bad input' });
  assert.equal(parseHostToQuickNote({ type: 'invalid', message: 123 }), null);
  assert.equal(parseHostToSidebar({ type: 'other' }), null);
  assert.deepEqual(parseQuickNotePersistedState({ editingId: 'note-1' }), { editingId: 'note-1' });
  assert.deepEqual(parseQuickNotePersistedState({ editingId: '' }), { editingId: null });
  assert.equal(
    validateNoteInput({
      text: '  ',
      scope: 'main',
      priority: 'none',
      remind: false,
      interval: '30min',
    }) !== null,
    true,
  );
  assert.equal(
    validateNoteInput(
      {
        text: 'Past date',
        scope: 'main',
        priority: 'none',
        remind: true,
        interval: 'date',
        remindDate: '2026-12-19',
        remindTime: '09:00',
      },
      { now: new Date(2026, 11, 20, 10, 0, 0) },
    ),
    'Pick a future date and time.',
  );
});

test('sidebar sort reorders notes within each scope group', () => {
  const notes = [
    sampleNote({
      id: 'older-high',
      text: 'Older high note',
      scope: 'feat/mindpin-v1',
      priority: 'high',
      createdAt: '2026-12-20T08:00:00.000Z',
    }),
    sampleNote({
      id: 'newer-low',
      text: 'Newer low note',
      scope: 'feat/mindpin-v1',
      priority: 'low',
      createdAt: '2026-12-20T09:00:00.000Z',
    }),
    sampleNote({
      id: 'older-loose',
      text: 'Older unclassified note',
      scope: UNCLASSIFIED,
      priority: 'medium',
      createdAt: '2026-12-20T07:00:00.000Z',
    }),
    sampleNote({
      id: 'newer-loose',
      text: 'Newer unclassified note',
      scope: UNCLASSIFIED,
      priority: 'none',
      createdAt: '2026-12-20T09:30:00.000Z',
    }),
  ];
  const now = new Date('2026-12-20T10:00:00.000Z');
  let ui = defaultSidebarUi();
  const model = () => sidebarModelFor(notes, ui, 'feat/mindpin-v1', now);

  assert.equal(model().pinned?.scope, 'feat/mindpin-v1');
  assert.deepEqual(model().pinned?.notes.map((note) => note.title), ['Older high note', 'Newer low note']);
  assert.deepEqual(model().unclassified?.notes.map((note) => note.title), ['Older unclassified note', 'Newer unclassified note']);

  ui = applySidebarMessage(ui, { type: 'sort', sort: 'recency' });
  assert.equal(ui.sort, 'recency');
  assert.equal(model().sort, 'recency');
  assert.equal(model().pinned?.scope, 'feat/mindpin-v1');
  assert.deepEqual(model().pinned?.notes.map((note) => note.title), ['Newer low note', 'Older high note']);
  assert.deepEqual(model().unclassified?.notes.map((note) => note.title), ['Newer unclassified note', 'Older unclassified note']);

  ui = applySidebarMessage(ui, { type: 'sort', sort: 'priority' });
  assert.deepEqual(model().pinned?.notes.map((note) => note.title), ['Older high note', 'Newer low note']);
  assert.deepEqual(model().unclassified?.notes.map((note) => note.title), ['Older unclassified note', 'Newer unclassified note']);
});

test('sidebar filter interactions hide notes outside the chosen scope or tag', () => {
  const notes = [
    sampleNote({ id: 'branch', text: 'This is a test note', tag: 'Mind pin', scope: 'feat/mindpin-v1', priority: 'low' }),
    sampleNote({
      id: 'loose',
      text: 'This is another test note',
      tag: 'Unclassified tag',
      scope: UNCLASSIFIED,
      priority: 'medium',
    }),
  ];
  let ui = defaultSidebarUi();
  const now = new Date('2026-12-20T09:02:00.000Z');
  const visible = () => visibleNoteTitles(sidebarModelFor(notes, ui, 'feat/mindpin-v1', now));

  assert.deepEqual(visible(), ['This is a test note', 'This is another test note']);

  ui = applySidebarMessage(ui, { type: 'filter', scope: 'branch' });
  assert.equal(ui.scopeFilter, 'branch');
  assert.deepEqual(visible(), ['This is a test note']);
  assert.equal(sidebarModelFor(notes, ui, 'feat/mindpin-v1', now).unclassified, null);

  ui = applySidebarMessage(ui, { type: 'filter', scope: 'unclassified' });
  assert.deepEqual(visible(), ['This is another test note']);
  assert.equal(sidebarModelFor(notes, ui, 'feat/mindpin-v1', now).pinned, null);

  ui = applySidebarMessage(ui, { type: 'filter', scope: 'all' });
  ui = applySidebarMessage(ui, { type: 'tag', tag: 'Mind pin' });
  assert.equal(ui.tag, 'Mind pin');
  assert.deepEqual(visible(), ['This is a test note']);

  ui = applySidebarMessage(ui, { type: 'tag', tag: null });
  assert.equal(ui.tag, null);
  assert.deepEqual(visible(), ['This is a test note', 'This is another test note']);
});

function sampleNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    text: 'Check Stripe webhook retry timeout on 504s',
    scope: 'feat/auth-flow',
    priority: 'high',
    tag: 'Billing',
    reminder: { kind: 'every', everyMinutes: 60, nextAt: '2026-12-18T18:00:00.000Z' },
    createdAt: '2026-12-18T17:04:00.000Z',
    updatedAt: '2026-12-18T17:04:00.000Z',
    completedAt: null,
    snoozedUntil: null,
    ...overrides,
  };
}

function draftFromNowhere() {
  return {
    text: 'ignored while editing',
    scope: UNCLASSIFIED,
    priority: 'none' as const,
    remind: false,
    interval: '30min' as const,
    updatedAt: '2026-12-18T17:00:00.000Z',
  };
}

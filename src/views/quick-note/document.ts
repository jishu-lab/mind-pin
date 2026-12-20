import { QUICK_NOTE_CSS } from './style';
import { renderDocument } from '../html';
import type { QuickNoteState } from '../messages';
import { quickNoteCompletionControl } from './state';

const NOTE_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M3 2.5h7.2L13.5 6v7.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zm6.8 1.2V6H13L9.8 3.7zM4.5 8h7v1.2h-7V8zm0 2.4h5v1.2h-5V10.4z"></path></svg>`;

export function renderQuickNoteHtml(options: {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  state: QuickNoteState;
}): string {
  const completion = quickNoteCompletionControl(options.state);
  const markDoneHidden = completion === 'markDone' ? '' : ' hidden';
  const reopenHidden = completion === 'reopen' ? '' : ' hidden';
  const dateHidden = options.state.remind && options.state.interval === 'date' ? '' : ' hidden';
  const remindDate = /^\d{4}-\d{2}-\d{2}$/.test(options.state.remindDate) ? options.state.remindDate : '';
  const remindTime = /^\d{2}:\d{2}$/.test(options.state.remindTime) ? options.state.remindTime : '09:00';
  const todayDate = /^\d{4}-\d{2}-\d{2}$/.test(options.state.todayDate) ? options.state.todayDate : '';
  const body = `<main class="canvas">
  <form class="card" id="note-form" autocomplete="off">
    <div class="card-head">
      <h1>${NOTE_ICON} Quick Note</h1>
      <p>Nothing here is required — just write and save</p>
    </div>
    <textarea id="text" rows="4" placeholder="What's on your mind?" aria-label="Note" spellcheck="true"></textarea>
    <div id="validation" class="validation" role="alert"></div>
    <div class="fields">
      <label class="field">
        <span class="field-label">Scope:</span>
        <span class="select-wrap" id="scope-wrap">
          <span class="adornment" id="scope-icon"></span>
          <select id="scope" aria-label="Scope"></select>
        </span>
      </label>
      <label class="field">
        <span class="field-label">Priority:</span>
        <span class="select-wrap" id="priority-wrap">
          <span class="adornment dot none" id="priority-dot"></span>
          <select id="priority" aria-label="Priority"></select>
        </span>
      </label>
      <label class="field">
        <span class="field-label">Tag:</span>
        <span class="select-wrap" id="tag-wrap">
          <select id="tag" aria-label="Tag"></select>
        </span>
        <input id="tag-input" class="tag-input" hidden placeholder="New tag" aria-label="New tag" autocomplete="off">
      </label>
    </div>
    <p class="helper">Scope defaults to your current branch · pick "Unclassified" if it's not tied to one.</p>
    <div class="divider"></div>
    <div class="remind-row">
      <label class="remind">
        <input id="remind" type="checkbox">
        <span>Remind me</span>
      </label>
      <span class="select-wrap">
        <select id="interval" aria-label="Reminder interval"></select>
      </span>
      <label class="custom-interval" id="custom-interval" hidden>
        <input id="custom-minutes" type="number" min="1" max="10080" step="1" inputmode="numeric" aria-label="Custom reminder minutes">
        <span>min</span>
      </label>
      <label class="date-interval" id="date-interval"${dateHidden}>
        <input id="remind-date" type="date" min="${todayDate}" value="${remindDate}" aria-label="Reminder date">
        <input id="remind-time" type="time" value="${remindTime}" aria-label="Reminder time">
      </label>
    </div>
    <div class="footer">
      <p id="return-line">Esc to close · returns right back to the editor</p>
      <div class="actions">
        <button type="button" id="mark-done" class="secondary"${markDoneHidden}>Mark Done</button>
        <button type="button" id="reopen" class="secondary"${reopenHidden}>Reopen</button>
        <button type="button" id="cancel" class="secondary">Cancel</button>
        <button type="button" id="save" class="primary">Save Note <span id="save-hint" class="hint">Ctrl+Enter</span></button>
      </div>
    </div>
  </form>
</main>`;
  return renderDocument({
    title: 'Quick Note',
    nonce: options.nonce,
    cspSource: options.cspSource,
    css: QUICK_NOTE_CSS,
    body,
    scriptUri: options.scriptUri,
    state: options.state,
  });
}

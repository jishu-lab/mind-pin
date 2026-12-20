import type { Priority } from '../../types';
import type { BranchGroup, NoteListItem, SidebarModel } from '../../store/grouping';
import { ICON, el, svgIcon } from '../dom';
import type { SidebarToHost, SidebarViewState } from '../messages';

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
  const root = document.getElementById('app');
  if (!root) {
    return;
  }
  let state = window.__PINGNOTES_STATE__ as SidebarViewState;
  let menu: HTMLDivElement | undefined;

  const post = (message: SidebarToHost) => vscode.postMessage(message);

  const closeMenu = () => {
    menu?.remove();
    menu = undefined;
  };

  const openMenu = (anchor: HTMLElement, items: { label: string; run: () => void }[]) => {
    closeMenu();
    const panel = el('div', { class: 'menu', role: 'menu' });
    for (const item of items) {
      const button = el('button', { type: 'button', role: 'menuitem' }, [item.label]);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        closeMenu();
        item.run();
      });
      panel.append(button);
    }
    document.body.append(panel);
    const rect = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    panel.style.top = `${rect.bottom + 4}px`;
    panel.style.left = `${Math.max(8, rect.right - width)}px`;
    menu = panel;
  };

  const render = () => {
    const scroll = root.scrollTop;
    closeMenu();
    root.replaceChildren();
    root.append(renderToolbar(state, post), renderFilters(state));
    if (state.model.tags.length > 0) {
      root.append(renderTags(state));
    }
    appendGroups(root, state, post, openMenu);
    root.scrollTop = scroll;
  };

  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const scopeChip = target.closest('button.chip');
    if (scopeChip instanceof HTMLElement) {
      const scope = scopeChip.dataset.scope;
      if (scope === 'all' || scope === 'branch' || scope === 'unclassified') {
        post({ type: 'filter', scope });
      }
      return;
    }
    const tagChip = target.closest('button.tag-chip');
    if (tagChip instanceof HTMLElement && tagChip.dataset.tag) {
      const tag = tagChip.dataset.tag;
      post({ type: 'tag', tag: state.model.tagFilter === tag ? null : tag });
    }
  });

  document.addEventListener('mousedown', (event) => {
    if (menu && event.target instanceof Node && !menu.contains(event.target)) {
      closeMenu();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeMenu();
    }
  });
  window.addEventListener('message', (event: MessageEvent) => {
    const message = event.data as { type?: string; state?: SidebarViewState };
    if (message?.type === 'state' && message.state) {
      state = message.state;
      render();
    }
  });

  render();
  post({ type: 'ready' });
}

function renderToolbar(state: SidebarViewState, post: (message: SidebarToHost) => void): HTMLElement {
  const add = el('button', { class: 'add', type: 'button', title: 'New note', 'aria-label': 'New note' }, ['+']);
  add.addEventListener('click', () => post({ type: 'capture' }));
  const select = el('select', { id: 'sort', 'aria-label': 'Sort notes' }) as HTMLSelectElement;
  for (const option of [
    { value: 'priority', label: 'Priority' },
    { value: 'recency', label: 'Recency' },
  ]) {
    const node = el('option', { value: option.value }, [option.label]);
    select.append(node);
  }
  select.value = state.model.sort;
  select.addEventListener('change', () => {
    const sort = select.value === 'recency' ? 'recency' : 'priority';
    post({ type: 'sort', sort });
  });
  return el('div', { class: 'toolbar' }, [add, el('div', { class: 'sort-wrap' }, [select])]);
}

function renderFilters(state: SidebarViewState): HTMLElement {
  const { counts, scopeFilter } = state.model;
  const row = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Scope' });
  const filters: { id: SidebarViewState['model']['scopeFilter']; label: string }[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'branch', label: `This Branch (${counts.branch})` },
    { id: 'unclassified', label: `Unclassified (${counts.unclassified})` },
  ];
  for (const filter of filters) {
    const pressed = filter.id === scopeFilter;
    const chip = el('button', {
      type: 'button',
      class: 'chip',
      role: 'radio',
      'data-scope': filter.id,
      'aria-checked': pressed ? 'true' : 'false',
      'aria-pressed': pressed ? 'true' : 'false',
    }, [filter.label]);
    row.append(chip);
  }
  return row;
}

function renderTags(state: SidebarViewState): HTMLElement {
  const row = el('div', { class: 'tags', role: 'toolbar', 'aria-label': 'Tags' });
  for (const tag of state.model.tags) {
    const pressed = state.model.tagFilter === tag;
    const chip = el('button', {
      type: 'button',
      class: 'tag-chip',
      'data-tag': tag,
      'aria-pressed': pressed ? 'true' : 'false',
    }, [tag]);
    row.append(chip);
  }
  return row;
}

function appendGroups(
  root: HTMLElement,
  state: SidebarViewState,
  post: (message: SidebarToHost) => void,
  openMenu: (anchor: HTMLElement, items: { label: string; run: () => void }[]) => void,
): void {
  const { model } = state;
  if (model.pinned) {
    const current = model.hasGitBranch && model.pinned.scope === model.currentBranch;
    root.append(renderGroup(model.pinned, {
      kind: current ? 'current' : model.pinned.scope === 'unclassified' ? 'unclassified' : 'plain',
      current,
      empty: emptyCopy(model, state.captureHint, model.pinned),
      post,
      openMenu,
    }));
  }
  if (model.unclassified) {
    root.append(renderGroup(model.unclassified, {
      kind: 'unclassified',
      current: false,
      empty: model.scopeFilter === 'unclassified' ? 'No unclassified notes.' : '',
      post,
      openMenu,
    }));
  }
  if (model.others) {
    root.append(renderOthers(model.others, state.expanded, post, openMenu));
  }
  if (!model.pinned && !model.unclassified && !model.others) {
    root.append(el('p', { class: 'empty' }, ['No notes in this view.']));
  }
}

function renderGroup(
  group: BranchGroup,
  options: {
    kind: 'current' | 'unclassified' | 'plain';
    current: boolean;
    empty: string;
    post: (message: SidebarToHost) => void;
    openMenu: (anchor: HTMLElement, items: { label: string; run: () => void }[]) => void;
  },
): HTMLElement {
  const title = el('div', { class: 'group-head' }, [
    el('span', { class: 'group-title' }, [group.title]),
    el('span', { class: 'group-count' }, [`(${group.count})`]),
  ]);
  if (options.current) {
    title.append(el('span', { class: 'current-badge' }, ['current']));
  }
  const section = el('section', { class: `group ${options.kind === 'plain' ? '' : options.kind}`.trim() }, [title]);
  if (group.notes.length === 0 && options.empty) {
    section.append(el('p', { class: 'empty' }, [options.empty]));
  }
  for (const note of group.notes) {
    section.append(renderNote(note, options.post, options.openMenu));
  }
  return section;
}

function renderOthers(
  others: { total: number; branches: BranchGroup[] },
  expanded: string[],
  post: (message: SidebarToHost) => void,
  openMenu: (anchor: HTMLElement, items: { label: string; run: () => void }[]) => void,
): HTMLElement {
  const section = el('section', { class: 'group' }, [
    el('div', { class: 'group-head' }, [
      el('span', { class: 'group-title' }, ['Other branches']),
      el('span', { class: 'group-count' }, [`(${others.total})`]),
    ]),
  ]);
  for (const branch of others.branches) {
    const open = expanded.includes(branch.scope);
    const chevron = svgIcon(ICON.chevron, 12);
    chevron.style.transform = open ? 'rotate(90deg)' : 'none';
    const row = el('button', {
      type: 'button',
      class: 'branch-row',
      'aria-expanded': open ? 'true' : 'false',
    }, [
      el('span', { class: 'chevron' }, [chevron]),
      svgIcon(ICON.branch, 13),
      el('span', { class: 'branch-name' }, [branch.title]),
      el('span', { class: 'group-count' }, [`(${branch.count})`]),
      el('span', { class: 'kept' }, ['kept until done']),
    ]);
    row.addEventListener('click', () => post({ type: 'toggleBranch', scope: branch.scope }));
    section.append(row);
    if (open) {
      for (const note of branch.notes) {
        section.append(renderNote(note, post, openMenu));
      }
    }
  }
  return section;
}

function renderNote(
  note: NoteListItem,
  post: (message: SidebarToHost) => void,
  openMenu: (anchor: HTMLElement, items: { label: string; run: () => void }[]) => void,
): HTMLElement {
  const check = el('button', { type: 'button', class: 'check', title: 'Mark done', 'aria-label': 'Mark done' });
  check.addEventListener('click', (event) => {
    event.stopPropagation();
    post({ type: 'done', id: note.id });
  });

  const meta = el('div', { class: 'meta' });
  if (note.tag) {
    meta.append(el('span', { class: 'pill tag' }, [note.tag]));
  }
  if (note.priorityLabel) {
    meta.append(el('span', { class: `pill pri ${note.priority}` }, [note.priorityLabel]));
  }
  meta.append(el('span', {}, [note.relativeTime]));
  if (note.reminderLabel) {
    meta.append(el('span', { class: 'reminder' }, [svgIcon(ICON.clock, 12), note.reminderLabel]));
  }

  const title = el('button', { type: 'button', class: 'title' }, [note.title]);
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    post({ type: 'open', id: note.id });
  });
  const body = el('div', {}, [title, meta]);
  const actions = el('div', { class: 'actions' });
  if (note.reminderLabel) {
    actions.append(iconButton('Snooze', ICON.clock, (anchor) => {
      openMenu(anchor, [
        { label: '30m', run: () => post({ type: 'snooze', id: note.id, minutes: 30 }) },
        { label: '1h', run: () => post({ type: 'snooze', id: note.id, minutes: 60 }) },
      ]);
    }));
  }
  if (note.moveTargets.length > 0) {
    actions.append(iconButton('Move', ICON.move, (anchor) => {
      openMenu(anchor, note.moveTargets.map((target) => ({
        label: target.label === 'Unclassified' ? 'Move to Unclassified' : `Move to ${target.label}`,
        run: () => post({ type: 'move', id: note.id, scope: target.id }),
      })));
    }));
  }
  actions.append(iconButton('Change priority', ICON.flag, (anchor) => {
    const choices: { id: Priority; label: string }[] = [
      { id: 'none', label: 'None' },
      { id: 'low', label: 'Low' },
      { id: 'medium', label: 'Medium' },
      { id: 'high', label: 'High' },
    ];
    openMenu(anchor, choices.map((choice) => ({
      label: choice.label,
      run: () => post({ type: 'priority', id: note.id, priority: choice.id }),
    })));
  }));
  actions.append(iconButton('Delete', ICON.trash, () => post({ type: 'delete', id: note.id })));

  return el('div', { class: 'note' }, [check, body, actions]);
}

function iconButton(
  label: string,
  path: string,
  onClick: (anchor: HTMLButtonElement) => void,
): HTMLButtonElement {
  const button = el('button', { type: 'button', class: 'icon-button', title: label, 'aria-label': label }, [
    svgIcon(path, 14),
  ]);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick(button);
  });
  return button;
}

function emptyCopy(model: SidebarModel, captureHint: string, group: BranchGroup): string {
  if (group.count > 0) {
    return '';
  }
  if (!model.hasGitBranch && model.scopeFilter === 'branch') {
    return 'No Git branch is checked out. New notes stay Unclassified.';
  }
  if (model.tagFilter) {
    return 'No notes with this tag.';
  }
  if (!model.hasGitBranch) {
    return `No notes yet. Press ${captureHint} to capture one.`;
  }
  return 'No notes on this branch yet.';
}

boot();

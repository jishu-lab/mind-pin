# PingNotes

PingNotes is a VS Code extension for the moments when a project thought shows up mid-call or mid-edit and has nowhere obvious to go. You write it in plain language, in the center of the editor, and PingNotes brings that same sentence back before it disappears.

A note and a task are the same thing. There is one item: a sentence, with optional scope, priority, tag, and reminder. Marking it done is how a task is completed.

## Overview & Problem Statement

During a call, a code review, or ordinary project work, small follow-ups show up faster than they can be filed. "Check the Stripe webhook retry on 504s." "Ask Ravi whether the staging Redis TTL changed." "Update the Node version in CI before release."

Capturing them usually means leaving the editor: a separate task app, a scratch file, a chat message to yourself, or a comment you hope you will see again. Each of those has enough friction that the thought stays in your head instead. And once the call moves on, or you switch Git branches, the thought is gone. A note buried on another branch is as lost as a note that was never written.

PingNotes lives inside VS Code so the capture step is a keystroke and the reminder step quotes the original words. Notes stay with the workspace, grouped by the branch they belong to, and they remain visible after a checkout or a merge.

## Design Philosophy

**Low cognitive load, including for neurodivergent users.** PingNotes tries to reduce the number of things a person has to remember. There is one kind of item, a small set of optional fields, and the same Quick Note surface for creating and editing. The safe exit is always Esc. Nothing about using it should feel like a chore, and someone who does not write code should still be able to read every label and finish the action.

**Plain human writing.** The body of a note is ordinary sentences. PingNotes does not ask people to learn `#tag`, `!high`, `@branch`, or any other inline syntax. Scope, priority, tag, and reminder are labeled controls under the text.

**Distraction-free capture.** Quick Note opens as its own editor tab on a blank canvas, centered, with the text area focused. The file you were editing stays in the tab strip. It is not drawn behind the card, so there is no code to read, scroll, or accidentally change while you write.

**Native theme adaptation.** Capture and the Notes sidebar are webviews painted with VS Code theme tokens (`--vscode-*`), so Dark Modern, Light Modern, and custom themes all look like the rest of the editor. Priority uses a word plus a semantic accent (error, warning, info) with a fixed fallback color, so High and Medium stay distinguishable when a theme's palette is unusual. Color is never the only signal.

## v1 Requirements & UX Workflow

### The path through a note

1. You are in `auth.service.ts` on `feat/auth-flow`. A follow-up comes up on the call.
2. You click the status bar pill or press `Ctrl+Alt+N` (`Cmd+Alt+N` on macOS).
3. A **Quick Note** tab opens on a blank canvas. The cursor is already in the text area. Scope is already `feat/auth-flow`.
4. You type the sentence. Priority, tag, and reminder stay untouched unless you want them.
5. You press `Ctrl+Enter` or click **Save Note**. The tab closes immediately and the cursor returns to `auth.service.ts` at the same position.
6. The note appears under the current branch in the Notes sidebar. The status bar count and the Activity Bar badge update.
7. When the reminder is due, a VS Code toast shows the sentence itself, with actions to open it, snooze it, or mark it done.

Esc or **Cancel** also closes the tab and restores the previous editor and cursor. If the text was non-empty, PingNotes keeps a workspace draft and restores it the next time Quick Note opens. A successful save clears the draft.

### Trigger & Quick Capture

Two entry points open the same Quick Note tab:

| Entry | Behavior |
| --- | --- |
| Status bar pill | Bottom-left, on the left side of the status bar, immediately to the right of the Git branch indicator. Always visible. Reads `3 Notes`, or `0 Notes` when nothing is open. Clicking it opens Quick Note. |
| Keyboard | `Ctrl+Alt+N` on Windows and Linux, `Cmd+Alt+N` on macOS. Command id: `pingnotes.openQuickNote`. |

The Activity Bar pin opens the Notes sidebar (below). It does not open the capture tab. The sidebar's **+** button does.

Quick Note is a webview editor tab titled **Quick Note**:

- The page background is the editor background. A single card is centered horizontally and sits in the upper-middle of the canvas. The rest of the canvas is empty.
- The card title is **Quick Note**. Beside it: "Nothing here is required — just write and save."
- The text area is focused as soon as the tab opens. Placeholder: "What's on your mind?"
- The footer reads "Esc to close · returns right back to {file}", using the previous editor's filename.
- **Cancel** is the secondary button. **Save Note** is the primary button and shows the `Ctrl+Enter` hint.
- When an existing open note is in the tab, **Mark Done** sits beside **Cancel** and **Save Note**. A completed note shows **Reopen** in that same place. A new note does not show either button.
- Save, Cancel, Mark Done, Reopen, and Esc all dispose the tab immediately. There is no second confirmation step. Focus returns to the previous text editor and the selection that was active when Quick Note opened.
- **Save Note**, **Mark Done**, **Reopen**, and `Ctrl+Enter` require non-whitespace text. Every metadata field can stay at its default.
- Opening an existing note from the sidebar or from a toast uses this same tab, filled in with that note. Saving updates it in place. **Mark Done** saves any edits, completes the note, and stops its reminder. **Reopen** saves any edits and returns the note to the open list.

Tab order inside the card is the text area, Scope, Priority, Tag, Remind me, the interval, the Custom minutes field when it is visible, Mark Done or Reopen when that button is shown, Cancel, then Save Note. Esc closes from any of those controls.

### Capture Fields

All metadata is optional. The only content is the sentence the person wrote.

| Field | Control | Default | Notes |
| --- | --- | --- | --- |
| Text | Multi-line text area | Empty, focused | Plain text. No syntax is parsed out of it. The first line is the sidebar title. |
| Scope | Dropdown | Current Git branch | Branch icon plus the branch name, for example `feat/auth-flow`. Helper text under the row: "Scope defaults to your current branch · pick "Unclassified" if it's not tied to one." |
| Priority | Dropdown | None | **None**, **Low**, **Medium**, **High**. The menu shows the word and a colored dot. |
| Tag | Dropdown | None | One plain label, such as `Billing`, `API`, `DevOps`, or `UX`. Stored and shown without a `#`. |
| Remind me | Checkbox plus interval dropdown | On, interval **Every 30 min** | A new Quick Note starts with Remind me checked. Unchecking disarms it and leaves the interval selection in place. Choosing **Custom…** reveals a minutes field beside the dropdown. Editing an existing note keeps that note's current reminder state. |

**Scope options** in v1 are the current branch, **Unclassified**, and any other branch that already has a note in this workspace. PingNotes does not list every branch on the remote. When `HEAD` has no branch name (detached, or no Git repository), the default is **Unclassified**.

**Tag options** are **None**, every tag already used in the workspace, and **Add tag…**. Add tag turns the control into a single-line text field for a new label. The label is stored as typed, without a `#`.

**Reminder intervals:**

| Interval | When it fires |
| --- | --- |
| Every 1 min | Repeating, 1 minute after save and after each fire. |
| Every 5 min | Repeating, 5 minutes. |
| Every 15 min | Repeating, 15 minutes. |
| Every 30 min | Repeating, 30 minutes after save and after each fire. |
| Every 1 hour | Repeating, 60 minutes. |
| Every 2 hours | Repeating, 120 minutes. |
| Tomorrow | Once, at 09:00 local time on the next calendar day. |
| Custom… | Repeating, any whole number of minutes from 1 to 10080. The minutes field appears beside the dropdown. |
| Pick a date… | Once, on a chosen local date and time. The date and time fields appear only while this option is selected and Remind me is checked. The date defaults to tomorrow and the time defaults to 09:00. |

The interval dropdown in the mockups shows **Every 30 min** on a new note and **Every 1 hour** when a reminder is already armed.

### Notes Sidebar

The sidebar is a webview view in its own Activity Bar container (a pin icon). The view title is **Project Notes**. The Activity Bar badge is the number of open notes, and it hides at zero.

The header has **+** (open a new Quick Note) and a sort control. Sort is **Priority** or **Recency**. Priority is the default: High, then Medium, then Low, then None, with newer notes first inside a level. Recency is newest first, ignoring priority.

**Scope filters** are single-select chips with open-note counts:

- **All** (default) — every open note, still grouped as below.
- **This Branch** — only the current branch group.
- **Unclassified** — only notes whose scope is Unclassified.

**Tag filters** are a second chip row, built from tags in use (`Billing`, `API`, `DevOps`, …). One tag can be selected at a time. It narrows the list inside the active scope filter. Scope-chip counts ignore the tag filter so they stay stable. Selecting the active tag chip clears it.

**Groups**, top to bottom, when **All** is selected:

1. **Current branch**, always expanded and pinned first. The heading is the branch name (shown in uppercase in the mockup, for example `FEAT/AUTH-FLOW`) with its count and a **current** badge. The section stays visible even when it has zero notes, so the anchor does not move.
2. **Unclassified**, directly underneath, expanded. Hidden when it has zero notes.
3. **Other branches**, collapsed at the bottom. Each row is a branch name, its open-note count, and the hint "kept until done". Expanding a row shows that branch's notes. Hidden when no other branch has notes.

A note keeps the scope it was saved with. Checking out another branch re-groups the sidebar and changes the default for *new* notes. It does not rewrite existing notes, and it does not drop them. A branch that has been merged or deleted still lists its notes under Other branches until they are completed, moved, or deleted.

Each open note row shows:

- A completion circle (the same action as Mark done).
- The note's first line, truncated to one line.
- A tag chip, when a tag is set.
- A priority chip when priority is not None. Compact labels are **Low**, **Med**, and **High**.
- A relative timestamp (`2m ago`, `1h ago`, `Yesterday`, `2d ago`).
- The armed interval (`Every 1 hour`) when a reminder is set.

Hovering a row reveals icon actions:

| Action | Effect |
| --- | --- |
| Mark done | Sets the note completed, removes it from open lists, counts, the badge, and the reminder schedule. |
| Snooze | Offers **30m** and **1h**. The note stays in the sidebar. Its next reminder moves to the end of the snooze. The chosen interval stays attached for later fires. |
| Move to Unclassified | Sets scope to Unclassified. Hidden when the note is already unclassified. |
| Delete | Removes the note and offers **Undo** on a short notification. There is no blocking confirm dialog. |

Clicking the row (not one of those actions) opens the note in the Quick Note tab for editing.

Completed notes leave the active sidebar in v1. A Done archive is intentionally not part of this release.

### Actionable Reminders

Reminders use VS Code's native notification toast, anchored in the corner of the window. The editor keeps focus. The toast does not open Quick Note and does not cover the file the person is editing beyond the usual notification area.

The toast quotes the note. A count-only message such as "3 notes pending" is not the v1 default. The body is the note's first line, trimmed if it is very long, plus its priority when one is set, then its scope and tag when those are set. VS Code draws the notification on one line, so the title and the quoted note are separated with an em dash. High notes use an error toast, Medium notes use a warning toast, and Low or unset notes use an information toast. Every reminder toast stays non-modal.

When several notes come due together, PingNotes shows one toast per note. VS Code stacks those notifications, so a second note does not wait for the first toast to close.

Each toast uses the single-note layout:

- Title: **PingNotes**, or **PingNotes · 🔴 High**, **PingNotes · 🟠 Med**, **PingNotes · 🔵 Low** when a priority is set.
- Preview after an em dash: the note text, scope, and tag (for example `PingNotes · 🔵 Low — Check Stripe webhook retry timeout on 504s — feat/auth-flow · API`).
- Buttons: **Mark Done**, **Snooze 30m**, **Open**, **Close**.

**Open** opens that note in Quick Note. **Snooze 30m** moves that note's next reminder out by 30 minutes. **Mark Done** completes that note. **Close**, and dismissing the toast with ×, leave the reminder schedule unchanged so the note fires again after its own interval. The same note does not open a second toast while its current toast is still on screen.

The dashed "Single-note reminder preview" frame in the reminders mockup is an annotation showing the single-note layout beside the older multi-note layout. Live reminders now use the single-note toast for each note.

**Passive awareness**, always on while notes are open:

- The status bar pill shows the open count. When one or more open notes are High, the pill uses the status-bar warning colors and reads `3 Notes · 1 High`.
- When one or more reminders are due or still waiting on a toast action, the pill switches to `$(bell-dot) 1 PingNotes due` or `$(bell-dot) N PingNotes due`. A High due reminder uses the status-bar error background; otherwise the pill uses the warning background. Clicking the due pill opens Project Notes. After every due reminder is marked done, snoozed, deleted, or closed, the pill returns to the open-note count.
- The Activity Bar badge shows the same open count.

**Settings** govern every reminder behavior. Defaults match the mockups.

| Setting | Default | Effect |
| --- | --- | --- |
| `pingnotes.reminders.enabled` | `true` | Turns scheduled toasts on or off. Notes, the sidebar, and the status bar stay available when this is off. |
| `pingnotes.reminders.showNoteText` | `true` | Includes the note text in the toast. When off, the toast keeps its title and actions and omits the note lines, for a shared screen or a call. The overflow hint in the mockup points at this setting. |
| `pingnotes.reminders.defaultInterval` | `30min` | Interval selected on a new Quick Note. One of `1min`, `5min`, `15min`, `30min`, `1h`, `2h`, `tomorrow`, `custom`, `date`. |
| `pingnotes.reminders.customMinutes` | `10` | Minutes used when the default interval is `custom`, and the starting value of the Custom minutes field. Whole minutes from 1 to 10080. |
| `pingnotes.statusBar.showHighPriorityAccent` | `true` | Uses the amber warning treatment and the `· N High` suffix when a High note is open. |
| `pingnotes.reminders.onWorkspaceOpen` | `true` | Shows a toast for each open note after startup. |
| `pingnotes.reminders.onBranchSwitch` | `true` | Shows a toast for each open note on the new branch when the Git branch changes. |
| `pingnotes.reminders.sound` | `true` | Plays a subtle sound when a PingNotes reminder fires. Overlapping fires share one playback. |

Toast snooze is **30m**. The sidebar snooze menu still offers **30m** and **1h**.

**Workspace open and branch switch.** These toasts use the same single-note layout and appear together when several notes qualify. They quote each open note on the new branch, or each open note in the workspace at startup. A note's schedule moves forward only when that reminder was already due, so an awareness toast does not delay the next real reminder. PingNotes will not stack a second toast for the same note while that note's toast is already on screen, and a branch toast will not repeat for that branch within the next minute and a half. Turning `pingnotes.reminders.enabled` off stops all of these toasts. The sidebar, the status bar, and Quick Note stay available.

## UX Mockups

The thin title strip at the top of each image is an annotation for the mockup. The product UI is the VS Code window under that strip.

### Centered Quick Capture (Dark Modern)

![PingNotes Quick Note centered on a blank canvas in the VS Code Dark Modern theme](docs/mockups/01-capture-dark.png)

A Quick Note tab on a blank dark canvas, with the previous file (`auth.service.ts`) only in the tab strip. The note is a normal sentence. Scope is the current branch `feat/auth-flow`, priority is High, the tag is Billing, and Remind me is on for every hour. The status bar pill (`3 Notes`) sits directly beside the branch name. Save returns to the editor; Esc does the same.

### Notes Sidebar and Quick Capture (Light Modern)

![PingNotes Notes sidebar beside a blank Quick Note card in the VS Code Light Modern theme](docs/mockups/02-capture-light.png)

The same capture card and sidebar, painted with Light Modern colors and no separate light-theme stylesheet. **All (5)** is selected, with tag chips and a Priority sort. The current branch is pinned on top, Unclassified follows, and Other branches stay collapsed with "kept until done". The Quick Note beside it is a fresh card: empty text, priority None, tag None, reminder off, scope still defaulting to `feat/auth-flow`.

### Actionable Reminders

![PingNotes reminder toasts quoting due notes over the editor in the Dark Modern theme](docs/mockups/03-reminders.png)

Reminders arrive while the code stays on screen. Each due note gets its own toast, with Mark Done, Snooze 30m, Open, and Close. VS Code stacks those toasts when more than one note is due. The status bar pill has switched to its amber High treatment (`3 Notes · 1 High`).

## Technical Architecture (v1 Defaults)

PingNotes v1 is a TypeScript VS Code extension with no account, no network calls, and no external backend. It activates on `onStartupFinished` so the status bar pill and the reminder scheduler exist before the first command.

**Git branch.** PingNotes reads the built-in Git extension (`vscode.git`), API version 1. The active repository is the one that contains the current editor's document URI, otherwise the first repository in the workspace. The current branch is `repo.state.HEAD.name`. `repo.state.onDidChange` refreshes the sidebar grouping and the default scope for new notes. Existing notes are left on the scope they were saved with.

**UI surfaces.**

- Quick Note is a `WebviewPanel` editor tab in the active editor group.
- The Notes sidebar is a `WebviewView` in an Activity Bar view container, with `view.badge` for the open count.
- The status bar item is left-aligned and ordered immediately to the right of the branch indicator. Its usual command is `pingnotes.openQuickNote`. While reminders are due, the pill uses `pingnotes.focusNotes` so a click opens Project Notes.
- Reminder toasts use `showErrorMessage`, `showWarningMessage`, or `showInformationMessage` from the note priority, always with `modal: false`, so they keep the native notification layout and never take over the editor.

**Theme tokens.** Webviews use the `--vscode-*` variables VS Code provides. Surfaces, text, borders, inputs, focus, buttons, badges, and list hover all come from those tokens, including:

- `--vscode-editor-background`, `--vscode-editor-foreground`, `--vscode-descriptionForeground`
- `--vscode-editorWidget-background`, `--vscode-widget-border`, `--vscode-focusBorder`
- `--vscode-input-background`, `--vscode-input-foreground`, `--vscode-input-border`, `--vscode-input-placeholderForeground`
- `--vscode-button-background`, `--vscode-button-foreground`, `--vscode-button-secondaryBackground`, `--vscode-button-secondaryForeground`
- `--vscode-badge-background`, `--vscode-badge-foreground`
- `--vscode-sideBar-background`, `--vscode-sideBar-foreground`, `--vscode-list-hoverBackground`
- `--vscode-dropdown-background`, `--vscode-dropdown-listBackground`, `--vscode-dropdown-foreground`, `--vscode-dropdown-border`
- `--vscode-font-family`, `--vscode-font-size`

Native `<select>` controls in Quick Note and the sidebar follow those dropdown tokens. The webview also sets `color-scheme` from `body.vscode-dark`, `body.vscode-light`, `body.vscode-high-contrast`, and `body.vscode-high-contrast-light`, so Windows Chromium paints the open option list in the active theme instead of a light OS popup.

Priority accents fall back in this order, and they are always paired with the words High, Medium, and Low:

- High: `var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c))`
- Medium: `var(--vscode-editorWarning-foreground, #cca700)`
- Low: `var(--vscode-editorInfo-foreground, #3794ff)`

The High status-bar pill uses `--vscode-statusBarItem-warningBackground` and `--vscode-statusBarItem-warningForeground`.

**Storage.** Notes are a single JSON document in extension workspace storage (`ExtensionContext.storageUri`), which VS Code keeps outside the project folder. The file is `pingnotes/notes.json`. It is not inside the Git work tree, so commits, checkouts, and merges do not move or delete it. With no folder open, PingNotes uses `ExtensionContext.globalStorageUri` and defaults scope to Unclassified. On first load, if `pingnotes/notes.json` is not on disk yet and a legacy `mindpin/notes.json` is present, PingNotes copies that file into `pingnotes/notes.json` so existing local notes stay available.

Writes are atomic: serialize to a temporary file in the same directory, then rename it over `notes.json`. The document is versioned so a later release can migrate it.

```json
{
  "version": 1,
  "notes": [
    {
      "id": "b7e1c2a0-4f0a-4a1e-9c2d-6a0e9f2b1c33",
      "text": "Check Stripe webhook retry timeout on 504s — Ravi mentioned staging might be timing out early.",
      "scope": "feat/auth-flow",
      "priority": "high",
      "tag": "Billing",
      "reminder": {
        "kind": "every",
        "everyMinutes": 60,
        "nextAt": "2026-12-18T18:06:00.000Z"
      },
      "createdAt": "2026-12-18T17:04:00.000Z",
      "updatedAt": "2026-12-18T17:04:00.000Z",
      "completedAt": null,
      "snoozedUntil": null
    }
  ]
}
```

`scope` is a branch name or `"unclassified"`. `priority` is `"none"`, `"low"`, `"medium"`, or `"high"`. `tag` is omitted when it is None. A one-shot Tomorrow reminder uses `"kind": "once"` and a `nextAt`, without `everyMinutes`. The v1 document has no file path and no line number. Those fields belong to Phase 2.

The reminder scheduler is in-process. Creating or editing a note rearms a timer for the soonest `nextAt`. When that timer fires, PingNotes shows the toast, then advances `nextAt` for repeating reminders or clears a one-shot reminder. Delays longer than Node's timer limit are clamped and rearmed. A short safety poll covers sleep and clock changes. Snooze only changes `nextAt` and `snoozedUntil`. Toast text is sent in the notification message itself, because VS Code ignores `MessageOptions.detail` on non-modal toasts.

## Phase 2 Roadmap

Phase 2 has two additions. Both stay out of v1 so the first release stays capture, the sidebar, and reminders.

### Inline file and line comments

Phase 2 adds an anchor in the code: right-click a file, or right-click a specific line, and attach the same kind of note to that spot. In the editor it shows up as an inline thread, in the spirit of a GitHub pull-request comment, built on VS Code's Comments API (`CommentController` and comment threads on a document range). The note remains one PingNotes item and still appears in the sidebar and in reminders.

This is explicitly deferred. v1 does not register comment controllers, does not add editor or explorer context-menu commands, and does not store a URI or a line range. Leaving that out keeps the first release to capture, the sidebar, and reminders.

### Cross-device note synchronization

Phase 2 also has to find a low-friction way to sync the same notes across devices. The capture step should not grow a sign-in, a second app, or a new thing to remember. Local `notes.json` stays the source of truth while a machine is offline, and a later sync fills in what the other devices wrote.

Options to evaluate, and keep or drop based on how little they ask of the person using PingNotes:

- **VS Code Settings Sync, or syncing through `globalState`.** Notes would travel with the editor profile the person already uses. This needs a check that workspace-scoped notes do not leak into the wrong folder, and that a machine with no network still reads and writes the local file.
- **A private GitHub Gist.** One secret gist per person, updated from the local document. This needs a quiet GitHub sign-in, conflict handling when two machines edit before either has synced, and a way to keep the gist private.
- **A small cloud sync of our own.** Possible if the first two cannot keep notes private and still feel invisible. It would have to stay optional, store as little as the note document, and never block capture when it is unreachable.

Whichever option wins has to preserve three things: privacy (notes are not public and are not used for anything else), offline-first local storage (the sidebar and reminders work with no account and no network), and zero cognitive load (no new syntax, no required setup to capture a note, and no dialog in the path of Quick Note). v1 does not sync. It only reads and writes the local JSON file.

## Development & Local Testing

From the repository root:

```bash
npm install
npm run compile
npm test
npm run lint
```

`npm run compile` typechecks and bundles the extension with esbuild. `npm run build` bundles only. `npm run watch` rebuilds while you edit.

### Extension Development Host

1. Open this folder in VS Code.
2. Press **F5**. The **Run PingNotes** launch configuration builds the extension and opens an Extension Development Host.
3. In that window, open a folder that is a Git repository.
4. Click the **Notes** status bar pill, or press `Ctrl+Alt+N` (`Cmd+Alt+N` on macOS), and save a note.
5. Open the PingNotes icon in the Activity Bar. The note is grouped under the current branch.
6. Arm a reminder, or check out a branch that already has open notes, and confirm the toast quotes the note.

### Package

```bash
npx @vscode/vsce package
```

This writes a `.vsix` in the repository root. Install it locally with **Extensions: Install from VSIX…**. Build output and `.vsix` files are gitignored.

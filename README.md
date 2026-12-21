# PingNotes

<p align="center"><img src="media/icon.png" alt="PingNotes icon" width="96"></p>

**Quick notes, tasks, and reminders right inside VS Code.** Jot down plain text notes, attach them to a Git branch (or keep them general), and set reminders that actually reach you.

No special syntax (`#`, `!`, etc.). No separate app. No account.

---

## How to Use

### 1. Add a note

Press `Ctrl+Alt+N` (`Cmd+Alt+N` on Mac), or click **Notes** in the bottom status bar.

![Quick Note modal](media/screenshots/quick-note.png)

- Type your note as plain text — every other field is optional.
- Optionally set a **Priority**, **Tag**, **Scope** (current Git branch or **Unclassified**), and **Reminder** (`1m`–`2h`, `Tomorrow`, custom minutes, or **Pick a date…**).
- Press `Ctrl+Enter` to save, or `Esc` to close (unfinished text stays saved as a draft).

### 2. Browse in the sidebar

Click the **PingNotes** icon in the Activity Bar to see all your notes.

![PingNotes sidebar](media/screenshots/sidebar.png)

- Your **current Git branch** stays pinned at the top, sorted by priority or recency.
- **Unclassified** and **other branches** stay grouped below — switching branches never hides or deletes your notes.

### 3. Act on reminders

![Priority reminder toast and status bar pill](media/screenshots/reminders.png)

- Due notes show a priority-colored toast quoting your note, light up the status bar pill, and play a chime.
- Click **Mark Done**, **Snooze 30m**, or **Open** right from the notification.

### 4. Edit or mark done

![Mark Done inside Quick Note](media/screenshots/mark-done.png)

Click any note to open it in Quick Note — edit it, click **Mark Done** to clear it and stop its reminder, or **Reopen** it later.

---

## Why PingNotes Started & Use Cases

PingNotes started out of a simple frustration: losing project notes taken during calls across sticky notes, chat tabs, and scratchpads. Once built, it turned out to fit almost anything you want to remember without leaving your editor:

- **Call & meeting follow-ups** — capture action items mid-call without switching windows or losing track of which branch they belong to.
- **Branch-specific TODOs** — keep loose ends attached to a feature branch so they resurface the moment you switch back.
- **Timed nudges** — remind yourself to check a deploy in 15 minutes, follow up on a PR in an hour, or review something tomorrow morning.
- **Quick thoughts** — jot down small bugs, ideas, or tasks you don't want to open Jira or Notion for.

---

## Settings

Open VS Code **Settings** (`Ctrl+,` / `Cmd+,`) and search for **PingNotes**:

- `pingnotes.reminders.showNoteText` — turn off to hide note text in notifications while screen-sharing.
- `pingnotes.reminders.sound` — toggle the reminder chime on or off.
- `pingnotes.reminders.defaultInterval` — set your default reminder interval (starts at 30 min).

---

## Privacy & Roadmap

- **100% local:** Notes are stored locally in VS Code. No cloud, no account, no tracking.
- **Planned next:** Inline file/line notes and optional cross-device sync.

---

MIT License · [GitHub](https://github.com/jishu-lab/ping-notes) · [jishu-lab](https://github.com/jishu-lab)

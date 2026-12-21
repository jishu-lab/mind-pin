# PingNotes

<p align="center"><img src="media/icon.png" alt="PingNotes icon" width="96"></p>

**PingNotes is a friendly little notepad inside VS Code for the thoughts that pop up mid-call or mid-task.** Jot it down in plain English, and PingNotes gently nudges you when it matters, so call notes stop getting lost across sticky notes, chat tabs, and Git branches.

No special syntax. No new app. No account. Just a note, right where you're already working.

---

## Quick Start (30 seconds)

1. **Open Quick Note.** Press `Ctrl+Alt+N` (`Cmd+Alt+N` on Mac), or click the **Notes** pill in the bottom status bar.
2. **Write your note** the way you'd say it out loud. For example: *"Ask Maya about Stripe retry timeout before standup."*
3. **Save** with `Ctrl+Enter` or the **Save Note** button. That's it.

Want to see all your notes? Click the **PingNotes pin icon** in the left Activity Bar.

> Nothing to memorize. No `#tags`, no `!priority`, no symbols. Everything else on the card is optional.

---

## How It Works

### 1. Capture a note mid-call

![Quick Note modal with callouts showing the Ctrl+Alt+N shortcut, branch scope, priority, and reminder options](media/screenshots/quick-note.png)

Quick Note opens as a calm, centered card, so your code isn't sitting behind it. Type your thought and, if you like, add:

- **Priority**: Low, Medium, or High.
- **Tag**: a simple label like `stripe`, `API`, or `billing`.
- **Scope**: your current Git branch is picked automatically. Choose **Unclassified** if the note isn't tied to a branch.
- **Reminder**: `Every 1 min`, `5 min`, `15 min`, `30 min`, `1 hour`, `2 hours`, `Tomorrow`, a custom number of minutes, or **Pick a date…** for an exact day and time.

Press `Esc` to close. If you typed something, PingNotes keeps it as a draft for next time.

### 2. Stay organized by what you're working on

![PingNotes sidebar with the current branch pinned on top, colored priorities, Unclassified notes, and other branches](media/screenshots/sidebar.png)

The PingNotes sidebar groups your notes by the branch they belong to:

- **Your current branch stays pinned at the top**, so what you're working on right now is always front and center.
- **Colored priorities** (High, Medium, Low) make urgent notes easy to spot at a glance.
- **Unclassified** holds general notes that aren't tied to a branch.
- **Other branches** stay grouped and kept until done. Switching branches never makes a note disappear.

### 3. Reminders you'll actually notice

![Priority reminder toast quoting the note, with Mark Done, Snooze and Open buttons, and the lit-up status bar pill](media/screenshots/reminders.png)

When a reminder is due, PingNotes:

- **Quotes your actual note**, not a vague "1 reminder due", so you know what it's about instantly.
- **Color-codes the toast by priority**, so a High note stands out.
- **Lights up the status bar pill** at the bottom until you've dealt with your due notes.
- **Plays a gentle chime**, so you notice even if you're looking elsewhere.

From the toast you can **Mark Done**, **Snooze 30m**, or **Open** the note. It stays out of your way and never blocks your code.

### 4. Check it off right where you read it

![Quick Note opened on an existing note, with the Mark Done button highlighted](media/screenshots/mark-done.png)

Click any note in the sidebar (or **Open** on a reminder) to see it in Quick Note. From there you can edit it, click **Mark Done** to clear it and stop its reminder, or **Reopen** it later if it turns out it wasn't finished after all.

---

## When PingNotes shines

- 📞 **Mid-call action items**: someone says "can you check the webhook retries?" and you want to capture it without leaving the call or your code.
- ☀️ **"Don't forget before standup"**: set a reminder for tomorrow morning and let PingNotes bring it back.
- 🌿 **Branch-specific TODOs**: keep the loose ends for `feat/checkout-retry` separate from `main`, and see them again when you return to that branch.
- 💡 **Quick thoughts**: small ideas and follow-ups you'd rather not open Jira, Notion, or a chat with yourself for.

---

## Handy settings

Open **Settings** (`Ctrl+,` / `Cmd+,`) and search for **PingNotes**:

- **Hide note text in reminders** (`pingnotes.reminders.showNoteText`): turn this off when you're screen-sharing or on a call, so your notes stay private.
- **Mute the reminder chime** (`pingnotes.reminders.sound`): keep the toast, skip the sound.
- **Pick your default reminder timing** (`pingnotes.reminders.defaultInterval`): new notes start at *Every 30 min*; change it to whatever suits you.

---

## Privacy & What's Next

🔒 **Your notes stay on your machine.** PingNotes stores them locally in VS Code. There's no account, no cloud, and no tracking.

🗺️ **Coming in Phase 2:**

- **Inline file and line notes**: attach a note to a specific file or line of code, like a comment thread.
- **Cross-device sync**: keep the same notes across your machines, still private and still working offline.

---

MIT License · Made with care by [jishu-lab](https://github.com/jishu-lab)

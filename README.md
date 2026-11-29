# Date Todo & Reminders (GNOME Shell Extension)

A lightweight, native GNOME Shell extension for managing date-based to-do lists and reminders directly from **both**:

1. **The Top Bar Indicator** — shows today's pending & overdue count badge with a full date-browsing planner popup (`By Date`, `Overdue`, `All`).
2. **The GNOME Clock / Calendar Dropdown** — integrates directly under GNOME's built-in calendar so clicking any date shows and lets you add tasks for that exact day.

## Features

- **Dual Placement:** Use the Top Bar popup, the Calendar Dropdown section, or both (live-synced).
- **Date-Based Task Management:** Browse tasks day-by-day (`◀`, `Today`, `▶`, `+1d`, `+7d`) or click dates directly in GNOME's calendar.
- **Task Notes & Topics + Inline Editing:** Attach optional notes/topics to any task (e.g., quiz syllabus or meeting details) and edit tasks inline anytime.
- **Optional Time & Priority:** Add tasks with `YYYY-MM-DD`, optional 24-hour `HH:MM` reminder time, and `Low` / `Med` / `High` priority.
- **Interactive Desktop Reminders:**
  - Timed reminders trigger GNOME notifications (including your task notes) with **Mark Done** and **Snooze** action buttons.
  - Configurable **Daily Summary** notification listing today's due and overdue tasks.
- **Persistent Local Storage:** Saved automatically to `~/.local/share/date-todo/tasks.json`.
- **Preferences UI:** Configure panel placement, calendar position, notifications, daily summary time, and snooze duration via `gnome-extensions prefs date-todo@shakib.github.io`.

## Supported GNOME Versions

- GNOME Shell **45, 46, 47, 48, 49, 50** (tested on Ubuntu 26.04 LTS with GNOME Shell 50.1).

## Installation (Any Linux with GNOME)

### Prerequisites

Make sure `gnome-extensions` and `glib-compile-schemas` are installed:

```bash
# Ubuntu / Debian
sudo apt install gnome-shell-extension-prefs libglib2.0-bin

# Fedora
sudo dnf install gnome-extensions-app glib2
```

### One-Step Install

```bash
git clone https://github.com/shakib-diu-436/dayplan-gnome.git
cd dayplan-gnome
chmod +x install.sh
./install.sh
```

Or with `make`:

```bash
make install
```

### Activate After Install

- **Wayland (Ubuntu default):** Log out and log back in once so GNOME Shell discovers and loads the newly installed extension.
- **X11:** Press `Alt + F2`, type `r`, and press `Enter`.

Verify status with:

```bash
gnome-extensions info date-todo@shakib.github.io
```

## Usage

- **Top Bar Popup:** Click the checklist badge in the top bar to switch between `By Date`, `Overdue`, and `All`, add tasks with optional `HH:MM` reminder times, toggle completion, or clear finished tasks.
- **GNOME Calendar:** Click the clock/date in the top bar, click any date on the calendar, and add or check off tasks right below the calendar.
- **Preferences:** Click the gear icon in the Top Bar popup or run:
  ```bash
  gnome-extensions prefs date-todo@shakib.github.io
  ```

## Development & Testing

```bash
# Run unit tests (requires gjs)
make test

# Build distributable .zip bundle into dist/
make pack

# Uninstall
make uninstall
```

## Project Structure

```text
dayplan-gnome/
├── extension.js                 # Extension entry point (enable/disable)
├── prefs.js                     # Adwaita preferences window
├── metadata.json                # GNOME Shell extension metadata
├── stylesheet.css               # GNOME Shell St theme styles
├── install.sh                   # Build, package, and install script
├── Makefile                     # Convenience targets
├── schemas/
│   └── org.gnome.shell.extensions.date-todo.gschema.xml
├── src/
│   ├── calendarSection.js       # GNOME DateMenu calendar integration
│   ├── dateUtils.js             # Date parsing, formatting, validation
│   ├── panelIndicator.js        # Top bar indicator & popup menu
│   ├── reminderManager.js       # Notification & snooze scheduler
│   ├── taskStore.js             # JSON persistence & reactive store
│   └── uiHelpers.js             # Shared task row UI component
└── tests/
    └── test_logic.js            # GJS unit tests
```

## License

[MIT](LICENSE)

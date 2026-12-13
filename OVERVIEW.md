Paseo Calendar gives Paseo agents tools to read, create, update, complete, and delete macOS Calendar events, Reminders, calendars, and aliases through the local ekctl CLI.

## How it works

This is a server-only plugin with no user interface. When an agent session opens on a macOS daemon, the plugin attaches 15 ekctl_* tools and brief usage instructions through the agent.open.before hook. On first use, it copies the locally installed ekctl binary into ~/Library/Application Support/paseo-calendar/PaseoCalendarHelper.app with EventKit usage descriptions, ad-hoc signs it with codesign, and launches it via /usr/bin/open without a shell so macOS can prompt for Calendar and Reminders permissions and return structured JSON output.

## Setup

Requires Paseo 0.21.2 or later running on a macOS 13.0 (Ventura) or later daemon.

1. Install ekctl on the macOS daemon host using Homebrew (`brew tap schappim/ekctl && brew install ekctl`) or download a prebuilt universal binary from the schappim/ekctl GitHub Releases page.
2. On first use, grant macOS Calendars and Reminders access to Paseo Calendar when prompted, or manage access under Paseo Calendar in System Settings -> Privacy & Security -> Calendars and Reminders.
3. If ekctl is installed outside PATH, /opt/homebrew/bin/ekctl, and /usr/local/bin/ekctl, set the EKCTL_BIN environment variable on the daemon host to the binary path.

See the repository README for full setup and usage examples.

## Capabilities, data access, and limits

Attached agent tools cover:

- Calendars and reminder lists: list calendars and reminder lists, create, update, and delete calendars, and manage ~/.ekctl/config.json aliases.
- Calendar events: list events by date range, today, tomorrow, or next upcoming, and inspect individual event details. Create, update, and delete events (with alarms, travel time, availability, and recurring event spans), and find free time slots across multiple calendars.
- Reminders: list reminders with completion and search filters, inspect details, create, update, complete, and delete reminders.

Data access and privacy:

- The plugin does not bundle or automatically download ekctl.
- The plugin writes only the helper app bundle and cache metadata under ~/Library/Application Support/paseo-calendar/. Command output is read from a temporary directory that is removed after each call.
- Calendar and reminder data are read from and written to your local macOS EventKit stores via ekctl, including synced iCloud, Exchange, and CalDAV accounts.
- Tool call results are returned to the calling agent session and sent to that agent's configured model provider as part of the conversation.
- Non-macOS daemons skip attaching tools because Apple EventKit is available on macOS only.

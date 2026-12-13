# Paseo Calendar

A server-only [Paseo](https://paseo.sh) plugin that exposes macOS Calendar and Reminders management to Paseo agents via [`ekctl`](https://github.com/schappim/ekctl).

## Prerequisites

- **macOS 13.0 (Ventura) or later** running the Paseo daemon
- **Paseo >= 0.21.2**
- **[`ekctl`](https://github.com/schappim/ekctl)** installed on the macOS daemon host

### 1. Install `ekctl`

Via Homebrew (recommended):

```bash
brew tap schappim/ekctl
brew install ekctl
```

Or download the prebuilt universal binary from [ekctl Releases](https://github.com/schappim/ekctl/releases) and place it on your `PATH` (for example `/usr/local/bin/ekctl`).

If `ekctl` lives at a custom path, set `EKCTL_BIN=/path/to/ekctl` in the daemon environment. By default, the plugin checks `EKCTL_BIN`, `/opt/homebrew/bin/ekctl`, `/usr/local/bin/ekctl`, and `PATH`.

### 2. Install the Paseo plugin

From GitHub:

```bash
paseo plugin add git:LCOOOOD/paseo-calendar
```

Or from a local clone:

```bash
paseo plugin install /absolute/path/to/paseo-calendar
```

### 3. Grant macOS EventKit permissions

On first use, the plugin copies the local `ekctl` binary into `~/Library/Application Support/paseo-calendar/PaseoCalendarHelper.app` with EventKit usage descriptions and an ad-hoc `codesign` signature, then launches it through `/usr/bin/open` so macOS can prompt for **Calendars** and **Reminders** access. You can manage permissions anytime under **Paseo Calendar** in **System Settings → Privacy & Security → Calendars / Reminders**.

## Tools Provided

| Tool | Description |
| --- | --- |
| `ekctl_list_calendars` | List all macOS calendars and reminder lists |
| `ekctl_manage_calendar` | Create, update, or delete a calendar |
| `ekctl_manage_alias` | List, set, or remove `~/.ekctl/config.json` aliases |
| `ekctl_list_events` | List events (`range`, `today`, `tomorrow`, `next`) with search & availability filters |
| `ekctl_show_event` | Show full details of a calendar event |
| `ekctl_add_event` | Create an event (alarms, travel time, availability, recurrence rules) |
| `ekctl_update_event` | Update an event, move calendars, edit alarms or recurring spans |
| `ekctl_delete_event` | Delete an event or recurring occurrence/span |
| `ekctl_find_free_time` | Find open time slots across calendars (`ekctl free`) |
| `ekctl_list_reminders` | List reminders with completion and search filters |
| `ekctl_show_reminder` | Show full details of a reminder |
| `ekctl_add_reminder` | Create a reminder with due date, priority, and notes |
| `ekctl_update_reminder` | Update a reminder's fields or completion status |
| `ekctl_complete_reminder` | Mark a reminder as completed |
| `ekctl_delete_reminder` | Delete a reminder |

## License

MIT

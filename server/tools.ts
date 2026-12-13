import { defineAgentTool, type AgentToolDefinition } from "@getpaseo/plugin/server";
import { z } from "zod";
import { pushFlag, runEkctl } from "./ekctl";

const timeFormatSchema = z
  .enum(["rfc3339", "compact"])
  .optional()
  .describe("Timestamp format: rfc3339 (default) or compact.");

const eventAvailabilityWriteSchema = z
  .enum(["busy", "free", "tentative", "unavailable"])
  .optional()
  .describe("Event availability status.");

const eventAvailabilityFilterSchema = z
  .enum(["busy", "free", "tentative", "unavailable", "notSupported"])
  .optional()
  .describe("Filter events by EventKit availability.");

const recurrenceSpanSchema = z
  .enum(["this", "future", "all"])
  .optional()
  .describe("Scope for recurring event edits/deletes: this (default), future, or all.");

const recurrenceFields = {
  recurrenceInterval: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Repeat every N periods (default 1)."),
  recurrenceEndCount: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Stop repeating after N occurrences."),
  recurrenceEndDate: z
    .string()
    .min(1)
    .optional()
    .describe("Stop repeating on this date (ISO 8601, shorthand, or 'none' on update)."),
  recurrenceDays: z
    .string()
    .min(1)
    .optional()
    .describe("Days of week, e.g. 'mon,wed,fri', '1mon', or '-1fri'."),
  recurrenceMonths: z
    .string()
    .min(1)
    .optional()
    .describe("Months of the year, comma-separated (1-12 or jan,feb...)."),
  recurrenceDaysOfMonth: z
    .string()
    .min(1)
    .optional()
    .describe("Days of the month, comma-separated (1-31 or -1 for last)."),
  recurrenceWeeksOfYear: z
    .string()
    .min(1)
    .optional()
    .describe("Weeks of the year, comma-separated (1-53 or negative from end)."),
  recurrenceDaysOfYear: z
    .string()
    .min(1)
    .optional()
    .describe("Days of the year, comma-separated (1-366 or negative from end)."),
  recurrenceSetPositions: z
    .string()
    .min(1)
    .optional()
    .describe("Set positions within recurrence period, e.g. '1' or '-1'."),
};

function appendRecurrenceFlags(
  args: string[],
  input: {
    recurrenceFrequency?: string;
    recurrenceInterval?: number;
    recurrenceEndCount?: number;
    recurrenceEndDate?: string;
    recurrenceDays?: string;
    recurrenceMonths?: string;
    recurrenceDaysOfMonth?: string;
    recurrenceWeeksOfYear?: string;
    recurrenceDaysOfYear?: string;
    recurrenceSetPositions?: string;
  },
): void {
  pushFlag(args, "--recurrence-frequency", input.recurrenceFrequency);
  pushFlag(args, "--recurrence-interval", input.recurrenceInterval);
  pushFlag(args, "--recurrence-end-count", input.recurrenceEndCount);
  pushFlag(args, "--recurrence-end-date", input.recurrenceEndDate);
  pushFlag(args, "--recurrence-days", input.recurrenceDays);
  pushFlag(args, "--recurrence-months", input.recurrenceMonths);
  pushFlag(args, "--recurrence-days-of-month", input.recurrenceDaysOfMonth);
  pushFlag(args, "--recurrence-weeks-of-year", input.recurrenceWeeksOfYear);
  pushFlag(args, "--recurrence-days-of-year", input.recurrenceDaysOfYear);
  pushFlag(args, "--recurrence-set-positions", input.recurrenceSetPositions);
}

const listCalendarsTool = defineAgentTool({
  name: "ekctl_list_calendars",
  title: "List macOS calendars and reminder lists",
  description:
    "List all macOS EventKit calendars and reminder lists, including their IDs, titles, types (event or reminder), account sources, colors, default flags, and writability.",
  input: z.object({
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    return runEkctl(["list", "calendars"], signal, input.timeFormat);
  },
});

const manageCalendarTool = defineAgentTool({
  name: "ekctl_manage_calendar",
  title: "Create, update, or delete a macOS calendar",
  description:
    "Create, update, or delete a macOS calendar via ekctl calendar subcommands.",
  input: z.object({
    action: z.enum(["create", "update", "delete"]).describe("Calendar action."),
    calendarId: z
      .string()
      .min(1)
      .optional()
      .describe("Calendar ID or alias (required for update and delete)."),
    title: z
      .string()
      .min(1)
      .optional()
      .describe("Calendar title (required for create, optional for update)."),
    color: z
      .string()
      .min(1)
      .optional()
      .describe("Hex color code such as #FF5500."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    if (input.action === "create") {
      if (!input.title) {
        return { isError: true, text: "title is required when action is 'create'." };
      }
      const args = ["calendar", "create"];
      pushFlag(args, "--title", input.title);
      pushFlag(args, "--color", input.color);
      return runEkctl(args, signal, input.timeFormat);
    }

    if (!input.calendarId) {
      return {
        isError: true,
        text: `calendarId is required when action is '${input.action}'.`,
      };
    }

    if (input.action === "update") {
      const args = ["calendar", "update", input.calendarId];
      pushFlag(args, "--title", input.title);
      pushFlag(args, "--color", input.color);
      return runEkctl(args, signal, input.timeFormat);
    }

    return runEkctl(["calendar", "delete", input.calendarId], signal, input.timeFormat);
  },
});

const manageAliasTool = defineAgentTool({
  name: "ekctl_manage_alias",
  title: "Manage ekctl calendar and reminder list aliases",
  description:
    "List, set, or remove friendly ekctl aliases stored in ~/.ekctl/config.json for calendar and reminder list IDs.",
  input: z.object({
    action: z.enum(["list", "set", "remove"]).describe("Alias action."),
    name: z
      .string()
      .min(1)
      .optional()
      .describe("Alias name such as 'work' or 'personal' (required for set/remove)."),
    id: z
      .string()
      .min(1)
      .optional()
      .describe("Calendar or reminder list UUID (required for set)."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    if (input.action === "list") {
      return runEkctl(["alias", "list"], signal, input.timeFormat);
    }
    if (!input.name) {
      return { isError: true, text: `name is required when action is '${input.action}'.` };
    }
    if (input.action === "set") {
      if (!input.id) {
        return { isError: true, text: "id is required when action is 'set'." };
      }
      return runEkctl(["alias", "set", input.name, input.id], signal, input.timeFormat);
    }
    return runEkctl(["alias", "remove", input.name], signal, input.timeFormat);
  },
});

const listEventsTool = defineAgentTool({
  name: "ekctl_list_events",
  title: "List macOS calendar events",
  description:
    "List macOS calendar events by date range, today, tomorrow, or next upcoming events. Supports comma-separated calendar IDs/aliases, search filtering, and availability filtering.",
  input: z.object({
    mode: z
      .enum(["range", "today", "tomorrow", "next"])
      .default("range")
      .describe("Query mode: range (ekctl list events), today, tomorrow, or next."),
    calendar: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Calendar ID or alias, or comma-separated list (e.g. 'work,personal'). Required on ekctl 1.8; optional on ekctl 1.9+ for all calendars.",
      ),
    from: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Start date for mode='range' (ISO 8601 or shorthand like 'today', 'tomorrow 9am', '+2h').",
      ),
    to: z
      .string()
      .min(1)
      .optional()
      .describe("End date for mode='range' (ISO 8601 or shorthand). Do not combine with days."),
    days: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Number of days ahead (for mode='range' when 'to' is omitted, or lookahead for mode='next')."),
    count: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Maximum number of upcoming events to return when mode='next'."),
    search: z
      .string()
      .min(1)
      .optional()
      .describe("Case-insensitive substring filter across title, location, and notes."),
    availability: eventAvailabilityFilterSchema,
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args =
      input.mode === "range" ? ["list", "events"] : [input.mode];

    pushFlag(args, "--calendar", input.calendar);
    if (input.mode === "range") {
      pushFlag(args, "--from", input.from);
      pushFlag(args, "--to", input.to);
      pushFlag(args, "--days", input.days);
    } else if (input.mode === "next") {
      pushFlag(args, "--count", input.count);
      pushFlag(args, "--days", input.days);
    }
    pushFlag(args, "--search", input.search);
    pushFlag(args, "--availability", input.availability);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const showEventTool = defineAgentTool({
  name: "ekctl_show_event",
  title: "Show macOS calendar event details",
  description: "Show full details of a specific calendar event by ID.",
  input: z.object({
    eventId: z.string().min(1).describe("Event ID."),
    occurrence: z
      .string()
      .min(1)
      .optional()
      .describe("Specific occurrence startDate or occurrenceDate for a recurring event."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["show", "event", input.eventId];
    pushFlag(args, "--occurrence", input.occurrence);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const addEventTool = defineAgentTool({
  name: "ekctl_add_event",
  title: "Create a macOS calendar event",
  description:
    "Create a new macOS calendar event with optional location, notes, all-day flag, alarms, travel time, URL, availability, and recurrence rules.",
  input: z.object({
    title: z.string().min(1).describe("Event title."),
    start: z
      .string()
      .min(1)
      .describe("Start date/time (ISO 8601 or shorthand like 'tomorrow 9am')."),
    end: z
      .string()
      .min(1)
      .describe("End date/time (ISO 8601 or shorthand like 'tomorrow 10am')."),
    calendar: z
      .string()
      .min(1)
      .optional()
      .describe("Target calendar ID or alias (defaults to system default calendar on ekctl 1.9+)."),
    location: z.string().optional().describe("Event location."),
    notes: z.string().optional().describe("Event notes."),
    allDay: z.boolean().optional().describe("Create as an all-day event."),
    url: z.string().optional().describe("Associated URL."),
    availability: eventAvailabilityWriteSchema,
    alarms: z
      .string()
      .optional()
      .describe("Comma-separated alarm offsets, e.g. '10m,1h', '+15m', or 'none'."),
    travelTime: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Travel time in minutes."),
    recurrenceFrequency: z
      .enum(["daily", "weekly", "monthly", "yearly"])
      .optional()
      .describe("Recurrence frequency."),
    ...recurrenceFields,
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["add", "event"];
    pushFlag(args, "--calendar", input.calendar);
    pushFlag(args, "--title", input.title);
    pushFlag(args, "--start", input.start);
    pushFlag(args, "--end", input.end);
    pushFlag(args, "--location", input.location);
    pushFlag(args, "--notes", input.notes);
    if (input.allDay) {
      args.push("--all-day");
    }
    pushFlag(args, "--url", input.url);
    pushFlag(args, "--availability", input.availability);
    pushFlag(args, "--alarms", input.alarms);
    pushFlag(args, "--travel-time", input.travelTime);
    appendRecurrenceFlags(args, input);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const updateEventTool = defineAgentTool({
  name: "ekctl_update_event",
  title: "Update a macOS calendar event",
  description:
    "Update an existing macOS calendar event. Only provided fields are modified. Supports moving calendars, editing alarms, and updating recurring event occurrences/spans.",
  input: z.object({
    eventId: z.string().min(1).describe("Event ID to update."),
    calendar: z
      .string()
      .min(1)
      .optional()
      .describe("Move event to another calendar (ID or alias)."),
    title: z.string().optional().describe("New title."),
    start: z.string().optional().describe("New start date/time."),
    end: z.string().optional().describe("New end date/time."),
    location: z.string().optional().describe("New location."),
    notes: z.string().optional().describe("New notes."),
    allDay: z.boolean().optional().describe("Mark as all-day (true/false)."),
    url: z.string().optional().describe("New URL."),
    availability: eventAvailabilityWriteSchema,
    alarms: z
      .string()
      .optional()
      .describe("Replace all alarms with comma-separated offsets (or 'none' to clear)."),
    addAlarms: z
      .string()
      .optional()
      .describe("Add comma-separated alarm offsets while keeping existing alarms."),
    travelTime: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Travel time in minutes."),
    occurrence: z
      .string()
      .min(1)
      .optional()
      .describe("Occurrence startDate or occurrenceDate for recurring events."),
    span: recurrenceSpanSchema,
    recurrenceFrequency: z
      .enum(["daily", "weekly", "monthly", "yearly", "none"])
      .optional()
      .describe("New recurrence frequency, or 'none' to stop repeating."),
    ...recurrenceFields,
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["update", "event", input.eventId];
    pushFlag(args, "--calendar", input.calendar);
    pushFlag(args, "--title", input.title);
    pushFlag(args, "--start", input.start);
    pushFlag(args, "--end", input.end);
    pushFlag(args, "--location", input.location);
    pushFlag(args, "--notes", input.notes);
    pushFlag(args, "--all-day", input.allDay);
    pushFlag(args, "--url", input.url);
    pushFlag(args, "--availability", input.availability);
    pushFlag(args, "--alarms", input.alarms);
    pushFlag(args, "--add-alarms", input.addAlarms);
    pushFlag(args, "--travel-time", input.travelTime);
    pushFlag(args, "--occurrence", input.occurrence);
    pushFlag(args, "--span", input.span);
    appendRecurrenceFlags(args, input);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const deleteEventTool = defineAgentTool({
  name: "ekctl_delete_event",
  title: "Delete a macOS calendar event",
  description:
    "Delete a macOS calendar event by ID. For recurring events, specify occurrence and/or span (this, future, or all).",
  input: z.object({
    eventId: z.string().min(1).describe("Event ID to delete."),
    occurrence: z
      .string()
      .min(1)
      .optional()
      .describe("Occurrence startDate or occurrenceDate for recurring events."),
    span: recurrenceSpanSchema,
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["delete", "event", input.eventId];
    pushFlag(args, "--occurrence", input.occurrence);
    pushFlag(args, "--span", input.span);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const findFreeTimeTool = defineAgentTool({
  name: "ekctl_find_free_time",
  title: "Find free time slots across macOS calendars",
  description:
    "Find open time slots across one or more macOS calendars using working hours, weekdays, meeting buffers, and start rounding.",
  input: z.object({
    calendar: z
      .string()
      .min(1)
      .describe("Calendar ID or alias, or comma-separated list (e.g. 'work,personal')."),
    duration: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Minimum slot length in minutes (default 30)."),
    from: z.string().min(1).optional().describe("Search start (default now)."),
    to: z.string().min(1).optional().describe("Search end (ISO 8601 or shorthand)."),
    days: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Days to search when 'to' is omitted (default 7)."),
    workingHours: z
      .string()
      .min(1)
      .optional()
      .describe("Daily window HH:MM-HH:MM (default 09:00-17:00) or 'all'."),
    weekdays: z
      .string()
      .min(1)
      .optional()
      .describe("Days to include: e.g. 'weekdays', 'weekends', 'all', 'mon-fri', 'mon,wed,fri'."),
    buffer: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Minutes of buffer around every meeting (default 0)."),
    round: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Round slot starts up to next multiple of N minutes, e.g. 15."),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Maximum slots to return (default 20)."),
    ignoreAllDay: z
      .boolean()
      .optional()
      .describe("Ignore all-day events entirely."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["free"];
    pushFlag(args, "--calendar", input.calendar);
    pushFlag(args, "--duration", input.duration);
    pushFlag(args, "--from", input.from);
    pushFlag(args, "--to", input.to);
    pushFlag(args, "--days", input.days);
    pushFlag(args, "--working-hours", input.workingHours);
    pushFlag(args, "--weekdays", input.weekdays);
    pushFlag(args, "--buffer", input.buffer);
    pushFlag(args, "--round", input.round);
    pushFlag(args, "--limit", input.limit);
    if (input.ignoreAllDay) {
      args.push("--ignore-all-day");
    }
    return runEkctl(args, signal, input.timeFormat);
  },
});

const listRemindersTool = defineAgentTool({
  name: "ekctl_list_reminders",
  title: "List macOS reminders",
  description:
    "List reminders in a macOS reminder list, with optional completion status and substring search filters.",
  input: z.object({
    list: z.string().min(1).describe("Reminder list ID or alias."),
    completed: z
      .boolean()
      .optional()
      .describe("Filter by completion status (true or false)."),
    search: z
      .string()
      .min(1)
      .optional()
      .describe("Case-insensitive substring filter across title and notes."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["list", "reminders"];
    pushFlag(args, "--list", input.list);
    pushFlag(args, "--completed", input.completed);
    pushFlag(args, "--search", input.search);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const showReminderTool = defineAgentTool({
  name: "ekctl_show_reminder",
  title: "Show macOS reminder details",
  description: "Show full details of a specific reminder by ID.",
  input: z.object({
    reminderId: z.string().min(1).describe("Reminder ID."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    return runEkctl(["show", "reminder", input.reminderId], signal, input.timeFormat);
  },
});

const addReminderTool = defineAgentTool({
  name: "ekctl_add_reminder",
  title: "Create a macOS reminder",
  description:
    "Create a new reminder in a macOS reminder list with optional due date, priority, and notes.",
  input: z.object({
    list: z.string().min(1).describe("Reminder list ID or alias."),
    title: z.string().min(1).describe("Reminder title."),
    due: z
      .string()
      .min(1)
      .optional()
      .describe("Due date/time (ISO 8601 or shorthand like 'fri 5pm')."),
    priority: z
      .number()
      .int()
      .min(0)
      .max(9)
      .optional()
      .describe("Priority: 0=none, 1=high, 5=medium, 9=low."),
    notes: z.string().optional().describe("Reminder notes."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["add", "reminder"];
    pushFlag(args, "--list", input.list);
    pushFlag(args, "--title", input.title);
    pushFlag(args, "--due", input.due);
    pushFlag(args, "--priority", input.priority);
    pushFlag(args, "--notes", input.notes);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const updateReminderTool = defineAgentTool({
  name: "ekctl_update_reminder",
  title: "Update a macOS reminder",
  description:
    "Update an existing macOS reminder. Only provided fields are changed.",
  input: z.object({
    reminderId: z.string().min(1).describe("Reminder ID to update."),
    title: z.string().optional().describe("New title."),
    due: z.string().optional().describe("New due date/time."),
    priority: z
      .number()
      .int()
      .min(0)
      .max(9)
      .optional()
      .describe("New priority: 0=none, 1=high, 5=medium, 9=low."),
    notes: z.string().optional().describe("New notes."),
    completed: z
      .boolean()
      .optional()
      .describe("Mark as completed (true) or incomplete (false)."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    const args = ["update", "reminder", input.reminderId];
    pushFlag(args, "--title", input.title);
    pushFlag(args, "--due", input.due);
    pushFlag(args, "--priority", input.priority);
    pushFlag(args, "--notes", input.notes);
    pushFlag(args, "--completed", input.completed);
    return runEkctl(args, signal, input.timeFormat);
  },
});

const completeReminderTool = defineAgentTool({
  name: "ekctl_complete_reminder",
  title: "Complete a macOS reminder",
  description: "Mark an existing macOS reminder as completed.",
  input: z.object({
    reminderId: z.string().min(1).describe("Reminder ID to complete."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    return runEkctl(["complete", "reminder", input.reminderId], signal, input.timeFormat);
  },
});

const deleteReminderTool = defineAgentTool({
  name: "ekctl_delete_reminder",
  title: "Delete a macOS reminder",
  description: "Delete a macOS reminder by ID.",
  input: z.object({
    reminderId: z.string().min(1).describe("Reminder ID to delete."),
    timeFormat: timeFormatSchema,
  }),
  async execute(input, { signal }) {
    return runEkctl(["delete", "reminder", input.reminderId], signal, input.timeFormat);
  },
});

export const ekctlTools: AgentToolDefinition[] = [
  listCalendarsTool,
  manageCalendarTool,
  manageAliasTool,
  listEventsTool,
  showEventTool,
  addEventTool,
  updateEventTool,
  deleteEventTool,
  findFreeTimeTool,
  listRemindersTool,
  showReminderTool,
  addReminderTool,
  updateReminderTool,
  completeReminderTool,
  deleteReminderTool,
];

import type { PluginServerContext } from "@getpaseo/plugin/server";
import { ekctlTools } from "./server/tools";

const AGENT_INSTRUCTIONS = [
  "macOS Calendar and Reminders are available via ekctl_* tools.",
  "Call ekctl_list_calendars first to discover calendar and reminder list IDs or aliases before querying or creating items.",
  "Date inputs accept ISO 8601 timestamps or shorthands such as today, tomorrow 9am, fri 5pm, or +1w.",
  "When updating or deleting a recurring calendar event, pass occurrence and span (this, future, or all) explicitly to avoid unintended edits across the whole series.",
].join(" ");

export default function contribute(server: PluginServerContext) {
  if (process.platform !== "darwin") {
    console.warn("[paseo-calendar] Skipped attaching ekctl tools: macOS daemon required.");
    return () => {};
  }

  const removeHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.purpose === "history") {
      return;
    }

    const next = { ...request };
    let changed = false;

    if (request.capabilities.tools) {
      next.tools = [...request.tools, ...ekctlTools];
      changed = true;
    }

    if (request.capabilities.appendSystemPrompt) {
      next.appendSystemPrompt = [
        ...(request.appendSystemPrompt ?? []),
        AGENT_INSTRUCTIONS,
      ];
      changed = true;
    }

    return changed ? next : undefined;
  });

  return () => {
    removeHook();
  };
}

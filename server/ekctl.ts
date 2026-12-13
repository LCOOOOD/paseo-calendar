import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { execCommand, type AgentToolResult } from "@getpaseo/plugin/server";

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 10 * 1024 * 1024;

const FALLBACK_PATHS = [
  "/opt/homebrew/bin/ekctl",
  "/usr/local/bin/ekctl",
];

const INSTALL_HINT =
  "ekctl was not found on this macOS daemon. Install it with `brew tap schappim/ekctl && brew install ekctl` or download a prebuilt binary from https://github.com/schappim/ekctl/releases, or set EKCTL_BIN to the binary path.";

const PERMISSION_HINT =
  "macOS denied EventKit access for ekctl. Grant permission in System Settings -> Privacy & Security -> Calendars and/or Reminders, then retry.";

export function pushFlag(
  args: string[],
  flag: string,
  value: string | number | boolean | undefined,
): void {
  if (value === undefined) return;
  const str = String(value);
  if (str.startsWith("-")) {
    args.push(`${flag}=${str}`);
  } else {
    args.push(flag, str);
  }
}

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveEkctlBinary(): Promise<string> {
  const envBin = process.env.EKCTL_BIN?.trim();
  if (envBin) {
    return envBin;
  }

  for (const candidate of FALLBACK_PATHS) {
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  return "ekctl";
}

function tryParseJson(raw: string): unknown | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface ExecErrorLike extends Error {
  code?: string | number;
  stdout?: string;
  stderr?: string;
  killed?: boolean;
}

export async function runEkctl(
  subcommandArgs: string[],
  signal?: AbortSignal,
  timeFormat?: "rfc3339" | "compact",
): Promise<AgentToolResult> {
  if (process.platform !== "darwin") {
    return {
      isError: true,
      text: "ekctl requires a macOS Paseo daemon (Apple EventKit is only available on macOS).",
    };
  }

  const args = [...subcommandArgs, "--format", "json"];
  if (timeFormat) {
    args.push("--time-format", timeFormat);
  }

  const binary = await resolveEkctlBinary();

  try {
    const { stdout, stderr } = await execCommand(binary, args, {
      timeout: DEFAULT_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      signal,
    });

    const parsed = tryParseJson(stdout);
    if (parsed !== undefined) {
      if (isRecord(parsed) && parsed.status === "error") {
        const errMsg =
          typeof parsed.error === "string" ? parsed.error : stdout.trim();
        return {
          isError: true,
          text: errMsg,
          structuredContent: parsed,
        };
      }
      return {
        text: JSON.stringify(parsed, null, 2),
        structuredContent: parsed,
      };
    }

    const fallbackText = stdout.trim() || stderr.trim() || "ok";
    return { text: fallbackText };
  } catch (err) {
    const execErr = err as ExecErrorLike;

    if (execErr.code === "ENOENT") {
      return {
        isError: true,
        text: INSTALL_HINT,
      };
    }

    const stdout = typeof execErr.stdout === "string" ? execErr.stdout : "";
    const stderr = typeof execErr.stderr === "string" ? execErr.stderr : "";
    const parsed = tryParseJson(stdout) ?? tryParseJson(stderr);

    if (execErr.code === 2) {
      const detail =
        isRecord(parsed) && typeof parsed.error === "string"
          ? parsed.error
          : stderr.trim() || stdout.trim();
      return {
        isError: true,
        text: detail ? `${detail}\n\n${PERMISSION_HINT}` : PERMISSION_HINT,
        ...(parsed !== undefined ? { structuredContent: parsed } : {}),
      };
    }

    if (isRecord(parsed) && typeof parsed.error === "string") {
      return {
        isError: true,
        text: parsed.error,
        structuredContent: parsed,
      };
    }

    const message =
      stderr.trim() || stdout.trim() || execErr.message || "ekctl command failed";
    return {
      isError: true,
      text: message,
    };
  }
}

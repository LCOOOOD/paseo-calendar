import { constants } from "node:fs";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { execCommand, type AgentToolResult } from "@getpaseo/plugin/server";

const DEFAULT_TIMEOUT_MS = 30_000;
const HELPER_PLIST_VERSION = 1;

const FALLBACK_PATHS = [
  "/opt/homebrew/bin/ekctl",
  "/usr/local/bin/ekctl",
];

const APP_SUPPORT_DIR = join(
  homedir(),
  "Library",
  "Application Support",
  "paseo-calendar",
);
const HELPER_APP_DIR = join(APP_SUPPORT_DIR, "PaseoCalendarHelper.app");
const HELPER_CONTENTS_DIR = join(HELPER_APP_DIR, "Contents");
const HELPER_MACOS_DIR = join(HELPER_CONTENTS_DIR, "MacOS");
const HELPER_BIN_PATH = join(HELPER_MACOS_DIR, "ekctl");
const HELPER_PLIST_PATH = join(HELPER_CONTENTS_DIR, "Info.plist");
const HELPER_META_PATH = join(APP_SUPPORT_DIR, "helper-meta.json");

const HELPER_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Paseo Calendar</string>
  <key>CFBundleExecutable</key>
  <string>ekctl</string>
  <key>CFBundleIdentifier</key>
  <string>sh.paseo.plugin.calendar.helper</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Paseo Calendar</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSBackgroundOnly</key>
  <false/>
  <key>LSUIElement</key>
  <true/>
  <key>NSCalendarsUsageDescription</key>
  <string>Paseo Calendar needs access to your Calendars to view and manage events.</string>
  <key>NSCalendarsFullAccessUsageDescription</key>
  <string>Paseo Calendar needs full access to your Calendars to view, create, update, and delete events.</string>
  <key>NSRemindersUsageDescription</key>
  <string>Paseo Calendar needs access to your Reminders to view and manage tasks.</string>
  <key>NSRemindersFullAccessUsageDescription</key>
  <string>Paseo Calendar needs full access to your Reminders to view, create, update, complete, and delete tasks.</string>
</dict>
</plist>
`;

const INSTALL_HINT =
  "ekctl was not found on this macOS daemon. Install it with `brew tap schappim/ekctl && brew install ekctl` or download a prebuilt binary from https://github.com/schappim/ekctl/releases, or set EKCTL_BIN to the binary path.";

const PERMISSION_HINT =
  "macOS denied EventKit access for Paseo Calendar. Grant permission to 'Paseo Calendar' in System Settings -> Privacy & Security -> Calendars and/or Reminders, then retry.";

interface HelperMeta {
  sourcePath: string;
  size: number;
  mtimeMs: number;
  plistVersion: number;
}

let helperSetupInFlight: Promise<string> | null = null;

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

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveEkctlBinary(): Promise<string | null> {
  const envBin = process.env.EKCTL_BIN?.trim();
  if (envBin) {
    if (await isExecutable(envBin)) {
      return realpath(envBin);
    }
    return null;
  }

  const candidates: string[] = [...FALLBACK_PATHS];
  const pathEnv = process.env.PATH ?? "";
  for (const dir of pathEnv.split(delimiter)) {
    const trimmed = dir.trim();
    if (trimmed) {
      candidates.push(join(trimmed, "ekctl"));
    }
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (await isExecutable(candidate)) {
      return realpath(candidate);
    }
  }

  return null;
}

async function readHelperMeta(): Promise<HelperMeta | null> {
  try {
    const raw = await readFile(HELPER_META_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<HelperMeta>;
    if (
      typeof parsed.sourcePath === "string" &&
      typeof parsed.size === "number" &&
      typeof parsed.mtimeMs === "number" &&
      typeof parsed.plistVersion === "number"
    ) {
      return parsed as HelperMeta;
    }
    return null;
  } catch {
    return null;
  }
}

async function buildHelperAppIfNeeded(
  sourceBinary: string,
  signal?: AbortSignal,
): Promise<string> {
  const sourceStat = await stat(sourceBinary);
  const meta = await readHelperMeta();

  if (
    meta &&
    meta.sourcePath === sourceBinary &&
    meta.size === sourceStat.size &&
    meta.mtimeMs === sourceStat.mtimeMs &&
    meta.plistVersion === HELPER_PLIST_VERSION &&
    (await isExecutable(HELPER_BIN_PATH)) &&
    (await fileExists(HELPER_PLIST_PATH))
  ) {
    return HELPER_APP_DIR;
  }

  await mkdir(HELPER_MACOS_DIR, { recursive: true });
  await copyFile(sourceBinary, HELPER_BIN_PATH);
  await chmod(HELPER_BIN_PATH, 0o755);
  await writeFile(HELPER_PLIST_PATH, HELPER_INFO_PLIST, "utf8");

  await execCommand("/usr/bin/codesign", ["--force", "--sign", "-", HELPER_APP_DIR], {
    timeout: DEFAULT_TIMEOUT_MS,
    signal,
  });

  const nextMeta: HelperMeta = {
    sourcePath: sourceBinary,
    size: sourceStat.size,
    mtimeMs: sourceStat.mtimeMs,
    plistVersion: HELPER_PLIST_VERSION,
  };
  await writeFile(HELPER_META_PATH, JSON.stringify(nextMeta, null, 2), "utf8");

  return HELPER_APP_DIR;
}

async function ensureHelperApp(
  sourceBinary: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!helperSetupInFlight) {
    helperSetupInFlight = buildHelperAppIfNeeded(sourceBinary, signal).finally(() => {
      helperSetupInFlight = null;
    });
  }
  return helperSetupInFlight;
}

async function readOptionalFile(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return "";
  }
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

  const binary = await resolveEkctlBinary();
  if (!binary) {
    return {
      isError: true,
      text: INSTALL_HINT,
    };
  }

  const args = [...subcommandArgs, "--format", "json"];
  if (timeFormat) {
    args.push("--time-format", timeFormat);
  }

  let tmpDir: string | null = null;

  try {
    const appDir = await ensureHelperApp(binary, signal);
    tmpDir = await mkdtemp(join(tmpdir(), "paseo-calendar-"));
    const stdoutPath = join(tmpDir, "stdout.txt");
    const stderrPath = join(tmpDir, "stderr.txt");

    await execCommand(
      "/usr/bin/open",
      [
        "-W",
        "-n",
        "-g",
        "-o",
        stdoutPath,
        "--stderr",
        stderrPath,
        appDir,
        "--args",
        ...args,
      ],
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
      },
    );

    const [stdout, stderr] = await Promise.all([
      readOptionalFile(stdoutPath),
      readOptionalFile(stderrPath),
    ]);

    const parsed = tryParseJson(stdout) ?? tryParseJson(stderr);
    if (parsed !== undefined) {
      if (isRecord(parsed) && parsed.status === "error") {
        const errMsg =
          typeof parsed.error === "string" ? parsed.error : stdout.trim();
        const text = /permission denied/i.test(errMsg)
          ? `${errMsg}\n\n${PERMISSION_HINT}`
          : errMsg;
        return {
          isError: true,
          text,
          structuredContent: parsed,
        };
      }
      return {
        text: JSON.stringify(parsed, null, 2),
        structuredContent: parsed,
      };
    }

    if (!stdout.trim() && stderr.trim()) {
      return {
        isError: true,
        text: stderr.trim(),
      };
    }

    return { text: stdout.trim() || "ok" };
  } catch (err) {
    const execErr = err as ExecErrorLike;
    const stderr = typeof execErr.stderr === "string" ? execErr.stderr : "";
    const stdout = typeof execErr.stdout === "string" ? execErr.stdout : "";
    const message =
      stderr.trim() || stdout.trim() || execErr.message || "ekctl command failed";
    return {
      isError: true,
      text: message,
    };
  } finally {
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

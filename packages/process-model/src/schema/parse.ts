import { SCHEMA_VERSION } from "../entries";
import { MIGRATIONS } from "./migrations";
import { ImportError, plainProblem } from "./problems";
import { projectSchema } from "./project";
import type { Project } from "../types";

/** The numbers of a version ("1.37.0"), or null when it is not three plain numbers. */
function versionNumbers(v: string): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True when `version` is a real version number that is newer than this build's schema (the file comes from a newer Cascade). */
export function isNewerSchemaVersion(version: string): boolean {
  const a = versionNumbers(version);
  const b = versionNumbers(SCHEMA_VERSION);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

export const NOT_A_PROJECT_FILE = "This is not a Cascade project file";
export const NEWER_FILE = "This file comes from a newer version of Cascade. Update the site to open it";

/**
 * Parses, migrates and validates project JSON (a file import, browser storage or the laptop server's store).
 * `now` stamps the change-log records a migration writes; it defaults to the current time.
 * The messages are the ones a person reads on the Home page, so they use plain words (no field or format names).
 */
export function parseProject(input: unknown, opts: { now?: string } = {}): Project {
  const now = opts.now ?? new Date().toISOString();
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new ImportError(NOT_A_PROJECT_FILE);
  let raw = input as Record<string, unknown>;
  if (raw.fileKind === "document") {
    throw new ImportError("This file holds one document, not a whole project. Import it on the Home page to add it to a project");
  }
  let version = String(raw.schemaVersion ?? "");
  if (!version) throw new ImportError(NOT_A_PROJECT_FILE);
  for (const m of MIGRATIONS) {
    if (version === m.from) {
      raw = m.migrate(raw, now);
      version = m.to;
    }
  }
  if (version !== SCHEMA_VERSION) {
    if (isNewerSchemaVersion(version)) throw new ImportError(NEWER_FILE);
    if (!versionNumbers(version)) throw new ImportError(NOT_A_PROJECT_FILE);
    throw new ImportError(`This file was saved by an older version of Cascade (${version}) that this site can no longer read`);
  }
  const res = projectSchema.safeParse(raw);
  if (!res.success) {
    const shown = res.error.issues.slice(0, 20);
    const plain = shown.map((i) => plainProblem(i));
    const first = plain.slice(0, 3).join("; ");
    const more = res.error.issues.length > 3 ? `; and ${res.error.issues.length - 3} more` : "";
    throw new ImportError(
      `This file looks like a Cascade project, but part of it is not valid, so nothing was imported. Problems found: ${first}${more}`,
      shown.map((i) => `${i.path.join(".")}: ${i.message}`),
      plain,
    );
  }
  return res.data as Project;
}

/**
 * What every migration step shares. A step takes the raw JSON of a project saved at schema version `from` and returns the raw
 * JSON of version `to`: it works on untyped data because the old shape no longer exists as a type.
 */
export type Migrate = (raw: Record<string, unknown>, now: string) => Record<string, unknown>;
export type Migration = { from: string; to: string; migrate: Migrate };

/** Actor name on change-log records written by a file update rather than by a person. */
export const SYSTEM_ACTOR = "System (file update)";

export function sameNameRaw(a: string, b: string): boolean {
  const n = (x: string) => x.trim().replace(/\s+/g, " ").toLowerCase();
  return n(a) !== "" && n(a) === n(b);
}

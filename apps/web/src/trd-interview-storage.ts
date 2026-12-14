import { parseInterviewView, type InterviewView } from "@gap/engine";

/*
 * The per-viewer conveniences of the TRD and gap interviews that are kept in the browser: the Keep marks, the last question looked at, the
 * view last chosen and "one question at a time". They touch window.localStorage, so they stay in the web app; the pure rules of the
 * interview are in @gap/engine (trd-interview-lib). Nothing is lost when storage is blocked: the page works without it.
 */

const KEPT = "gap-trd-interview-kept";
const LAST = "gap-trd-interview-last";
const where = (projectId: string, trdId: string) => `${projectId}:${trdId}`;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage is blocked or full: the page works without it. A Keep mark is only a tally, never a loss.
  }
}

/** The questions whose project value the person has looked at and kept, for this TRD in this project. Empty when storage is unavailable. */
export function readKept(projectId: string, trdId: string): Set<string> {
  try {
    const raw = JSON.parse(read(`${KEPT}:${where(projectId, trdId)}`) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
export function writeKept(projectId: string, trdId: string, kept: ReadonlySet<string>): void {
  write(`${KEPT}:${where(projectId, trdId)}`, JSON.stringify([...kept]));
}

/** The key of the question last looked at, so "Continue where you left off" can return to it. */
export function readLast(projectId: string, trdId: string): string | undefined {
  return read(`${LAST}:${where(projectId, trdId)}`) ?? undefined;
}
export function writeLast(projectId: string, trdId: string, key: string): void {
  write(`${LAST}:${where(projectId, trdId)}`, key);
}


const VIEW = "gap-trd-interview-view";
const ONE = "gap-trd-interview-one";

/** The view this person last chose for this TRD, if the browser kept it. */
export function readView(projectId: string, trdId: string): InterviewView | undefined {
  return parseInterviewView(read(`${VIEW}:${where(projectId, trdId)}`));
}
export function writeView(projectId: string, trdId: string, view: InterviewView): void {
  write(`${VIEW}:${where(projectId, trdId)}`, view);
}

/** True when the person last left the list on "one question at a time". False when the browser kept nothing. */
export function readOne(projectId: string, trdId: string): boolean {
  return read(`${ONE}:${where(projectId, trdId)}`) === "1";
}
export function writeOne(projectId: string, trdId: string, one: boolean): void {
  write(`${ONE}:${where(projectId, trdId)}`, one ? "1" : "0");
}


const GAP_VIEW = "gap-interview-view";

/** The map view ("process" or "areas") this person last opened in the gap interview of this project; the list is never stored (it is the default). */
export function readGapView(projectId: string): "process" | "areas" | undefined {
  const v = parseInterviewView(read(`${GAP_VIEW}:${projectId}`));
  return v === "process" || v === "areas" ? v : undefined;
}
export function writeGapView(projectId: string, view: "process" | "areas"): void {
  write(`${GAP_VIEW}:${projectId}`, view);
}


export class ImportError extends Error {
  constructor(
    message: string,
    /** The checker's own wording with field paths ("sampling.plans.0.id: Required"): for logs and tests, never shown to a person. */
    readonly issues: string[] = [],
    /** The same problems in the words a person sees ("sampling plan 1, id is missing"). */
    readonly plainIssues: string[] = [],
  ) {
    super(message);
  }
}

/** Words for the parts of a project file, as the person sees them in the site. A key not listed falls back to its own name in plain lower-case words. */
const PART_WORDS: Record<string, string> = {
  meta: "project details",
  title: "title",
  scope: "scope",
  interview: "interview",
  answers: "interview answers",
  sources: "sources",
  source: "sending site",
  target: "receiving site",
  gapOverlays: "gap decisions",
  changeLog: "change log",
  versionHistory: "version history",
  custom: "custom units and items",
  tailoring: "document sections chosen",
  stepScope: "process steps chosen",
  document: "document settings",
  contentRefs: "content versions",
  settings: "settings",
  excipients: "excipients",
  facility: "facility areas",
  processes: "process descriptions",
  sampling: "sampling plans",
  risk: "risk assessments",
  trd: "technical requirements documents",
  mbr: "batch records",
  points: "sample points",
  steps: "process steps",
  batches: "batches",
  items: "items",
  actions: "actions",
  fields: "fields",
};
/** A list that sits directly under a part: the pair reads as one name ("sampling plan 3"). */
const LIST_WORDS: Record<string, string> = {
  "sampling.plans": "sampling plan",
  "risk.assessments": "risk assessment",
  "trd.documents": "technical requirements document",
  "mbr.records": "batch record",
  "versionHistory.entries": "saved version",
};
/** What one entry of a list is called. */
const ENTRY_WORDS: Record<string, string> = {
  points: "sample point",
  steps: "process step",
  batches: "batch",
  items: "item",
  actions: "action",
  sources: "source",
  answers: "interview answer",
  gapOverlays: "gap decision",
  changeLog: "change log record",
  sections: "section",
  blocks: "block",
  rows: "row",
};
const humanKey = (k: string): string => k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
const isIndex = (s: string | undefined): s is string => s !== undefined && /^\d+$/.test(s);

/** A project path ("sampling.plans.0.points.2.test") in the words a person sees ("sampling plan 1, sample point 3, test"). */
function plainPath(path: readonly PropertyKey[]): string {
  const out: string[] = [];
  const segs = path.map(String);
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]!;
    const pairWord = LIST_WORDS[`${seg}.${segs[i + 1] ?? ""}`];
    if (pairWord) {
      const idx = segs[i + 2];
      if (isIndex(idx)) {
        out.push(`${pairWord} ${Number(idx) + 1}`);
        i += 2;
      } else {
        out.push(`${pairWord}s`);
        i += 1;
      }
      continue;
    }
    const next = segs[i + 1];
    if (isIndex(next)) {
      out.push(`${ENTRY_WORDS[seg] ?? PART_WORDS[seg] ?? humanKey(seg)} ${Number(next) + 1}`);
      i += 1;
      continue;
    }
    out.push(isIndex(seg) ? `entry ${Number(seg) + 1}` : (PART_WORDS[seg] ?? humanKey(seg)));
  }
  return out.join(", ");
}

/** What a checker issue says, without developer words. A hand-written message of the schema (code "custom") is already plain and is kept. */
function plainReason(issue: { code: string; message: string; input?: unknown }): string {
  switch (issue.code) {
    case "custom":
      return issue.message;
    case "invalid_type":
      return issue.input === undefined ? "is missing" : "has the wrong kind of value";
    case "invalid_value":
    case "invalid_union":
      return "is not one of the allowed choices";
    case "too_small":
      return "is empty or too small";
    case "too_big":
      return "is too large";
    case "invalid_format":
      return "is not in the expected form";
    default:
      return "is not valid";
  }
}

/** One checker issue as plain words: where it is, then what is wrong. */
export function plainProblem(issue: { path: readonly PropertyKey[]; code: string; message: string; input?: unknown }): string {
  const where = plainPath(issue.path);
  const why = plainReason(issue);
  if (issue.code === "custom") return where ? `${why} (${where})` : why;
  return `${where || "the file"} ${why}`;
}

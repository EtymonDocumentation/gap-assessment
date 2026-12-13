/**
 * The module registry: the one list of the modules an account can hold (the "modules" on its plan). Everything that has to know a
 * module's key, plain-word name, route base or refusal wording reads it from here, so a new module is one entry instead of a
 * constant in every route file and a hook in every page.
 *
 * "gap" is the gap assessment itself, which every account has; the saved-answers library is part of it and uses the key "gap".
 * The keys are what the server stores on an account, so they never change.
 */
export interface ModuleInfo {
  /** The key stored on the account's plan. */
  readonly id: string;
  /** Plain-word name shown in the signed-in header ("Gap assessment, TRD"). */
  readonly label: string;
  /** The server's refusal reads "This account does not include the <refusalName>." */
  readonly refusalName: string;
  /** First path segment of the module's pages in the web app ("/sampling/..."); null when the module has no pages of its own. */
  readonly route: string | null;
  /** Heading of the web app's "not included" box for the module's pages. */
  readonly pageTitle: string;
  /** How the web app's "not included" box names the module ("This account does not include the <pageName> module."). */
  readonly pageName: string;
}

export const MODULES = [
  { id: "gap", label: "Gap assessment", refusalName: "gap assessment", route: null, pageTitle: "Gap assessment", pageName: "gap assessment" },
  { id: "sampling", label: "Sampling plan", refusalName: "sampling module", route: "sampling", pageTitle: "Sampling plan", pageName: "sampling" },
  { id: "risk", label: "Risk assessment", refusalName: "risk module", route: "risk", pageTitle: "Risk assessment", pageName: "risk" },
  { id: "trd", label: "TRD", refusalName: "technical requirements document module", route: "trd", pageTitle: "Technical requirements document (TRD)", pageName: "TRD" },
  { id: "mbr", label: "Batch record", refusalName: "batch record module", route: "mbr", pageTitle: "Batch record", pageName: "batch record" },
  { id: "excipient", label: "Excipient assessment", refusalName: "excipient assessment module", route: "excipient", pageTitle: "Excipient assessment", pageName: "excipient" },
] as const satisfies readonly ModuleInfo[];

export type ModuleId = (typeof MODULES)[number]["id"];

const BY_ID: ReadonlyMap<string, (typeof MODULES)[number]> = new Map(MODULES.map((m) => [m.id, m]));

/** The registry entry for a module key, or undefined for a key the registry does not know. */
export function moduleInfo(id: string): (typeof MODULES)[number] | undefined {
  return BY_ID.get(id);
}

/** The module whose pages live under this path ("/trd/writeups" is the TRD), or undefined. */
export function moduleOfPath(path: string): (typeof MODULES)[number] | undefined {
  const base = /^\/([^/]+)(\/|$)/.exec(path)?.[1];
  return base === undefined ? undefined : MODULES.find((m) => m.route === base);
}

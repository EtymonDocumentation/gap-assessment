import type { SeedStatus, TrdField, TrdOverride } from "@gap/process-model";
import { seedValueText } from "./trd-outline";

/**
 * How a TRD field reads: the override if there is one, else the value that came in, else "not established". Own file (it needs only
 * trd-outline) so mbr-values.ts and trd-writeup.ts can read a field without importing trd.ts, which imports them (breaks cycle 1).
 */

export const NO_REASON_RECORDED = "No reason recorded";

const text = (v: string | undefined) => (v ?? "").trim();

export interface EffectiveValue {
  status: SeedStatus;
  /** The TRD value as a reader sees it: unknown stays visible, a guess is labelled. */
  text: string;
  provisional: boolean;
  overridden: boolean;
  /** The project value (pulled) as text, when there is one. */
  pulledText?: string;
  reason?: string;
  by?: string;
  at?: string;
}

/** What the override says, as a seed answer, so the same wording rules apply to typed and pulled values. */
function overrideAnswer(o: TrdOverride) {
  const shown = [text(o.display), text(o.unit)].filter(Boolean).join(" ");
  return {
    status: o.status,
    ...(shown ? { display: shown } : {}),
    ...(o.status === "tbd" && shown ? { provisional: true as const } : {}),
  };
}

/** The TRD value of a field: the override if there is one, else the value that came in, else "not established". */
export function effectiveField(f: TrdField): EffectiveValue {
  const pulledText = f.pulled ? seedValueText(f.pulled) : undefined;
  if (f.override) {
    const a = overrideAnswer(f.override);
    return { status: a.status, text: seedValueText(a), provisional: Boolean("provisional" in a && a.provisional), overridden: true, ...(pulledText !== undefined ? { pulledText } : {}), reason: f.override.reason?.trim() || NO_REASON_RECORDED, by: f.override.by, at: f.override.at };
  }
  if (f.pulled) return { status: f.pulled.status, text: pulledText!, provisional: Boolean(f.pulled.provisional), overridden: false, pulledText };
  return { status: "not_established", text: seedValueText({ status: "not_established" }), provisional: false, overridden: false };
}


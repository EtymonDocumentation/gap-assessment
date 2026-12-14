/** The moment of a sampling point and how a placed sampling step names its samples (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { MBR_SAMPLE_MOMENTS, type MbrSampleMoment, type SamplingPoint } from "@gap/process-model";

// ------------------------------------------------------------------ sampling steps at their moment

/**
 * The moment of a plan point as a key a block can have a place for. A point inside a hold reads as the start, the end or "during" the hold;
 * otherwise the timing choice names it. No timing choice (or "other") gives no key: the sample then has no place and shows as an open item,
 * because nothing is guessed.
 */
export function sampleMomentKey(p: SamplingPoint): MbrSampleMoment | undefined {
  const o = p.timing.options[0];
  if (!o) return undefined;
  if (p.flow?.holdId) return o === "beginning" ? "hold_start" : o === "end" ? "hold_end" : o === "other" ? undefined : "hold_during";
  return (MBR_SAMPLE_MOMENTS as readonly string[]).includes(o) ? (o as MbrSampleMoment) : undefined;
}


/** "sample SP-001" or "samples SP-001, SP-002": how a placed sampling step names its sample numbers. */
export const samplesWords = (points: readonly string[]) => `sample${points.length === 1 ? "" : "s"} ${points.join(", ")}`;


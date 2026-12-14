import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { documentFileStem, type DocumentFileKind } from "../src/lib";

// The six Output pages used to build their file names inline (17 places). These are the names those pages produced, so moving the
// naming into one function cannot change a file a person already downloads, and a new document kind has to add its row here.
const meta = { title: "ARX-217 transfer (fictional)", id: "prj-1" };
const DAY = "2026-12-14";

describe("documentFileStem", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${DAY}T10:00:00.000Z`));
  });
  afterEach(() => vi.useRealTimers());

  it("names the gap assessment from the project title and the date (one per project, no id)", () => {
    expect(documentFileStem(meta, "gap")).toBe(`arx-217-transfer-fictional-gap-assessment-${DAY}`);
  });

  it("starts the project-title names with the kind, then the project, the id and the date", () => {
    expect(documentFileStem(meta, "excipient", "EXA-001")).toBe(`excipient-assessment-arx-217-transfer-fictional-EXA-001-${DAY}`);
    expect(documentFileStem(meta, "risk", "RAS-001")).toBe(`risk-assessment-arx-217-transfer-fictional-RAS-001-${DAY}`);
    expect(documentFileStem(meta, "mbr", "MBR-001")).toBe(`mbr-arx-217-transfer-fictional-MBR-001-${DAY}`);
    expect(documentFileStem(meta, "trd", "TRD-001")).toBe(`trd-arx-217-transfer-fictional-TRD-001-${DAY}`);
    expect(documentFileStem(meta, "trd-evidence", "TRD-001")).toBe(`trd-evidence-arx-217-transfer-fictional-TRD-001-${DAY}`);
  });

  it("puts the part of a split batch record between the id and the date", () => {
    expect(documentFileStem(meta, "mbr", "MBR-001", { extra: ["part2"] })).toBe(`mbr-arx-217-transfer-fictional-MBR-001-part2-${DAY}`);
  });

  it("keeps the project title out of the short sampling names and adds the version and the figure style", () => {
    expect(documentFileStem(meta, "sampling-plan", "SPL-001", { versionLabel: "v2", extra: ["time-scale"] })).toBe(`sampling-plan-spl-001-v2-time-scale-${DAY}`);
    expect(documentFileStem(meta, "cmo-instructions", "SPL-001", { versionLabel: "v2" })).toBe(`cmo-instructions-spl-001-v2-${DAY}`);
    expect(documentFileStem(meta, "sampling-bom", "SPL-001", { versionLabel: "v2" })).toBe(`sampling-bom-spl-001-v2-${DAY}`);
  });

  it("says draft for a working copy and nothing for a project with no version history", () => {
    expect(documentFileStem(meta, "sampling-bom", "SPL-001", { versionLabel: "Working copy" })).toBe(`sampling-bom-spl-001-draft-${DAY}`);
    expect(documentFileStem(meta, "sampling-bom", "SPL-001", { versionLabel: "" })).toBe(`sampling-bom-spl-001-${DAY}`);
  });

  it("has a name for every kind, and the id of the project stands in for a missing title", () => {
    const kinds: DocumentFileKind[] = ["gap", "excipient", "risk", "mbr", "trd", "trd-evidence", "sampling-plan", "cmo-instructions", "sampling-bom"];
    for (const k of kinds) expect(documentFileStem({ title: "", id: "P-3" }, k, "X-1")).toMatch(new RegExp(`-${DAY}$`));
    expect(documentFileStem({ title: "", id: "P-3" }, "trd", "TRD-001")).toBe(`trd-p-3-TRD-001-${DAY}`);
  });
});

import { describe, expect, it } from "vitest";
import { nextId } from "../src/shared/ids";
import { countOf, plural } from "../src/shared/text";

describe("countOf / plural", () => {
  it("uses the singular for exactly one and the plural for everything else, zero included", () => {
    expect(countOf(1, "row")).toBe("1 row");
    expect(countOf(0, "row")).toBe("0 rows");
    expect(countOf(2, "row")).toBe("2 rows");
  });

  it("takes the unusual plural from the caller", () => {
    expect(countOf(1, "activity", "activities")).toBe("1 activity");
    expect(countOf(3, "activity", "activities")).toBe("3 activities");
  });

  it("plural is the same function under the older name", () => {
    expect(plural(1, "difference", "differences")).toBe("1 difference");
    expect(plural(4, "difference", "differences")).toBe("4 differences");
  });
});

describe("nextId", () => {
  it("starts at 001 when nothing is taken", () => {
    expect(nextId("EXA", [])).toBe("EXA-001");
  });

  it("goes one past the highest number, not the count, so a gap is not filled", () => {
    expect(nextId("TRD", ["TRD-001", "TRD-004"])).toBe("TRD-005");
  });

  it("counts ids that only survive in the change log (callers pass them too): an id is never reused", () => {
    expect(nextId("EXL", ["EXL-001", undefined, "EXL-007"])).toBe("EXL-008");
  });

  it("ignores other prefixes, other shapes and a prefix that only starts the same", () => {
    expect(nextId("RA", ["RAS-009", "RA-002", "RA-x", "RA-3b", "RA2-050", "", undefined])).toBe("RA-003");
  });

  it("pads to the width the kind uses", () => {
    expect(nextId("ST", ["ST-09"], 2)).toBe("ST-10");
    expect(nextId("ST", [], 2)).toBe("ST-01");
    expect(nextId("AR", ["AR-99"], 2)).toBe("AR-100");
    expect(nextId("SPL", ["SPL-999"])).toBe("SPL-1000");
  });
});

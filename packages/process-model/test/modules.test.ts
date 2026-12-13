import { describe, expect, it } from "vitest";
import { MODULES, moduleInfo, moduleOfPath } from "../src/index";

describe("module registry", () => {
  it("lists the six module keys the accounts store, once each", () => {
    expect(MODULES.map((m) => m.id)).toEqual(["gap", "sampling", "risk", "trd", "mbr", "excipient"]);
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length);
  });

  it("gives the plain-word names the signed-in header shows", () => {
    expect(moduleInfo("trd")?.label).toBe("TRD");
    expect(moduleInfo("mbr")?.label).toBe("Batch record");
    expect(moduleInfo("nope")).toBeUndefined();
  });

  it("finds the module from a page path, and none for the other pages", () => {
    expect(moduleOfPath("/sampling/tables")?.id).toBe("sampling");
    expect(moduleOfPath("/trd")?.id).toBe("trd");
    expect(moduleOfPath("/excipient/library")?.id).toBe("excipient");
    expect(moduleOfPath("/trdx")).toBeUndefined();
    expect(moduleOfPath("/")).toBeUndefined();
    expect(moduleOfPath("/interview")).toBeUndefined();
  });
});

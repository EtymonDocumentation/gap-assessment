import type { Side, Entry } from "./entry";

/**
 * A structural item inside a unit operation (a parameter, piece of equipment,
 * material, in-process control, study or document). Field names are defined
 * by the catalog, which keeps custom parameters and custom unit operations
 * possible without code changes.
 */
export interface ModelItem {
  key: string;
  label: string;
  custom?: boolean;
  fields: Record<string, Entry>;
}

export type CollectionKind = "param" | "equip" | "mat" | "ipc" | "study" | "doc";

export const COLLECTION_KINDS: readonly CollectionKind[] = ["param", "equip", "mat", "ipc", "study", "doc"];

export const COLLECTION_LABELS: Record<CollectionKind, string> = {
  param: "Process parameters",
  equip: "Equipment",
  mat: "Materials and components",
  ipc: "In-process controls and sampling",
  study: "Validation and supporting studies",
  doc: "Procedures, systems and training",
};

export interface UnitOperation {
  key: string;
  label: string;
  custom?: boolean;
  sequence: number;
  /** Unit-operation level fields, e.g. "presence". */
  fields: Record<string, Entry>;
  collections: Record<CollectionKind, Record<string, ModelItem>>;
}

export interface ProcessModel {
  side: Side;
  site: { fields: Record<string, Entry> };
  unitOperations: Record<string, UnitOperation>;
}

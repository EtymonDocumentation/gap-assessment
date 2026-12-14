/**
 * Shared process data model.
 *
 * This package is deliberately free of gap-assessment logic so that the
 * future TRD and MBR generators can read the same ProcessModel, Entry and
 * Source structures without restructuring.
 */

export * from "./entry";
export * from "./source";
export * from "./model";
export * from "./answers";
export * from "./custom";
export * from "./document";
export * from "./project";
export * from "./actor";
export * from "./versions";

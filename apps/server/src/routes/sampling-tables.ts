import { companyTableSnapshotSchema } from "@gap/process-model";
import { z } from "zod";
import type { Route } from "../http";
import { uuidLibraryRoutes } from "./library";

// A table is the shared company-table shape plus the library's own bookkeeping (when it was made, and its edit history). Unknown
// extra fields are kept as given so a newer web app does not lose data on an older server.
const tableSchema = companyTableSnapshotSchema
  .extend({
    id: z.unknown().optional(),
    name: z.string({ error: "The table needs a name." }).min(1, "The table needs a name.").max(200),
    version: z.string({ error: "The table needs a version." }).max(100),
    rows: z.array(companyTableSnapshotSchema.shape.rows.element).max(1000, "The table has too many rows."),
    createdAt: z.string().max(40).optional(),
    updatedAt: z.string().max(40).optional(),
    history: z.array(z.record(z.string(), z.unknown())).max(2000).optional(),
  })
  .passthrough();

export const samplingTableRoutes: Route[] = uuidLibraryRoutes({
  module: "sampling",
  folder: "sampling-tables",
  path: "/api/sampling-tables",
  collectionKey: "tables",
  itemKey: "table",
  noun: "sampling table",
  limitNoun: "sampling tables",
  auditName: "sampling-table",
  auditIdKey: "tableId",
  schema: tableSchema,
});

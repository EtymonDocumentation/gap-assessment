import { riskMethodSnapshotSchema } from "@gap/process-model";
import { z } from "zod";
import type { Route } from "../http";
import { uuidLibraryRoutes } from "./library";

// A method is the shared snapshot shape (name, version, document reference, owner, configuration) plus the library's own
// bookkeeping (when it was made, and its edit history). Unknown extra fields are kept as given so a newer web app does not lose
// data on an older server.
const methodSchema = riskMethodSnapshotSchema
  .extend({
    id: z.unknown().optional(),
    name: z.string({ error: "The method needs a name." }).min(1, "The method needs a name.").max(200),
    version: z.string({ error: "The method needs a version." }).min(1, "The method needs a version.").max(100),
    createdAt: z.string().max(40).optional(),
    updatedAt: z.string().max(40).optional(),
    history: z.array(z.record(z.string(), z.unknown())).max(2000).optional(),
  })
  .passthrough();

export const riskMethodRoutes: Route[] = uuidLibraryRoutes({
  module: "risk",
  folder: "risk-methods",
  path: "/api/risk-methods",
  collectionKey: "methods",
  itemKey: "method",
  noun: "risk method",
  limitNoun: "risk methods",
  auditName: "risk-method",
  auditIdKey: "methodId",
  schema: methodSchema,
});

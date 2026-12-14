import { subsectionLibraryItemSchema } from "@gap/process-model";
import { z } from "zod";
import type { Route } from "../http";
import { uuidLibraryRoutes } from "./library";

// The Plan subsections library is part of the sampling module, so it is gated exactly like the company sampling tables.
// A library item is the shared shape plus the library's bookkeeping (when it was made, and its edit history, which keeps what
// each earlier version said). Unknown extra fields are kept so a newer web app does not lose data on an older server.
const itemSchema = subsectionLibraryItemSchema
  .extend({
    id: z.unknown().optional(),
    name: z.string({ error: "The subsection needs a name." }).min(1, "The subsection needs a name.").max(200),
    version: z.string({ error: "The subsection needs a version." }).max(100),
    blocks: subsectionLibraryItemSchema.shape.blocks.max(500, "The subsection is too long."),
    createdAt: z.string().max(40).optional(),
    updatedAt: z.string().max(40).optional(),
    history: z.array(z.record(z.string(), z.unknown())).max(2000).optional(),
  })
  .passthrough();

export const subsectionRoutes: Route[] = uuidLibraryRoutes({
  module: "sampling",
  folder: "subsections",
  path: "/api/subsections",
  collectionKey: "items",
  itemKey: "item",
  noun: "subsection",
  limitNoun: "subsections",
  auditName: "subsection",
  auditIdKey: "itemId",
  schema: itemSchema,
});

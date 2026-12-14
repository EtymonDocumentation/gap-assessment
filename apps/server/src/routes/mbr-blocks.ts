import { mbrLibraryBlockSchema, type MbrLibraryBlock } from "@gap/process-model";
import type { Route } from "../http";
import { readableIdLibraryRoutes } from "./library";

// A block id is the readable id of the library ("filling_run"). The pattern keeps anything but letters, digits and underscores out of
// the file name, so the id can be used as the file name directly.
export const mbrBlockRoutes: Route[] = readableIdLibraryRoutes<MbrLibraryBlock>({
  module: "mbr",
  folder: "mbr-blocks",
  path: "/api/mbr-blocks",
  collectionKey: "blocks",
  itemKey: "block",
  noun: "block",
  limitNoun: "batch record blocks",
  auditName: "mbr-block",
  auditIdKey: "blockId",
  schema: mbrLibraryBlockSchema,
  idPattern: /^[a-z][a-z0-9_]{0,59}$/,
  invalidIdMessage: "That block id is not valid.",
  mismatchMessage: "The block id in the address and in the block differ.",
});

import { trdLibraryWriteupSchema, type TrdLibraryWriteup } from "@gap/process-model";
import type { Route } from "../http";
import { readableIdLibraryRoutes } from "./library";

// A write-up id is the readable id of the library ("wu_compounding"). The pattern keeps anything but letters, digits and underscores out
// of the file name, so the id can be used as the file name directly.
export const trdWriteupRoutes: Route[] = readableIdLibraryRoutes<TrdLibraryWriteup>({
  module: "trd",
  folder: "trd-writeups",
  path: "/api/trd-writeups",
  collectionKey: "writeups",
  itemKey: "writeup",
  noun: "write-up",
  limitNoun: "write-ups",
  auditName: "trd-writeup",
  auditIdKey: "writeupId",
  schema: trdLibraryWriteupSchema,
  idPattern: /^[a-z][a-z0-9_]{0,59}$/,
  invalidIdMessage: "That write-up id is not valid.",
  mismatchMessage: "The write-up id in the address and in the write-up differ.",
});
import { EXCIPIENT_LIBRARY_ID, excipientLibraryRecordSchema, type ExcipientLibraryRecord } from "@gap/process-model";
import type { Route } from "../http";
import { readableIdLibraryRoutes } from "./library";

// The record id is the file name, so it is checked against the same pattern the record schema uses before it is used in a path.
// Removing a saved excipient needs a reason; it is kept in the server's audit log with the id.
export const excipientLibraryRoutes: Route[] = readableIdLibraryRoutes<ExcipientLibraryRecord>({
  module: "excipient",
  folder: "excipient-library",
  path: "/api/excipient-library",
  collectionKey: "records",
  itemKey: "record",
  noun: "saved excipient",
  limitNoun: "saved excipients",
  auditName: "excipient-library",
  auditIdKey: "recordId",
  schema: excipientLibraryRecordSchema,
  idPattern: EXCIPIENT_LIBRARY_ID,
  invalidIdMessage: "That saved excipient id is not valid.",
  mismatchMessage: "The id in the address and in the saved excipient differ.",
  auditSave: (record) => ({ version: record.version }),
  reasonMessage: "Write a short reason for removing it.",
});

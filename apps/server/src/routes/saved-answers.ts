import { savedAnswerSetSchema } from "@gap/process-model";
import type { Route } from "../http";
import { uuidLibraryRoutes } from "./library";

/**
 * Saved answer sets of one account: interview answers kept outside any project and offered to another project after the author's
 * review. Like the other per-account libraries they are plain JSON files in the account's folder; deleting moves the file to the trash.
 * The shared set shape (name, sides, answers ...) keeps unknown extra fields as given, so a newer web app does not lose data on an older
 * server. The id is the server's to hand out.
 */
export const savedAnswerRoutes: Route[] = uuidLibraryRoutes({
  module: "gap",
  folder: "saved-answers",
  path: "/api/saved-answers",
  collectionKey: "sets",
  itemKey: "set",
  noun: "saved answer set",
  limitNoun: "saved answer sets",
  auditName: "saved-answers",
  auditIdKey: "setId",
  schema: savedAnswerSetSchema,
});

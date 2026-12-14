/**
 * Where each page sits, for the breadcrumb at the top of the page: "Project name > Area > Page". The area is the top-level menu the page is
 * under (Documents or Library), matching the menu's own grouping (nav.tsx), so a person who found a page through the menu sees the same
 * words above its title. Parts with a path are links; the last part is the page itself, so it is plain text.
 *
 * A page that is shared by a list and one record (the TRD list and one TRD) names the list in the trail; the page passes the record's own
 * name as `crumb`, and the list part becomes a link back to the list. The libraries (templates, guidance, saved answers, and the tables,
 * subsections, methods, ready-made steps and process descriptions of each module) belong to the browser, not to a project, so their trail
 * has no project part.
 */
import { trailOf, type Trail, type TrailPart } from "./routes";

export type { Trail, TrailPart };

/** The trail of a route, or undefined for a route that has none (Home, the account pages). The trails themselves are rows of the route table (routes.ts). */
export function pageTrail(path: string): Trail | undefined {
  return trailOf(path);
}

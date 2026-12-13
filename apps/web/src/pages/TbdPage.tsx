import { isOverdue, localDate, openReviewItems, TBD_DEFINITION, tbdItems, tbdSummary, tbdSummaryText } from "@gap/engine";
import { excipientAssessments } from "@gap/process-model";
import { useMemo } from "react";
import { Empty } from "../components";
import { EXCIPIENT_PATH } from "../excipient-ui";
import { excipientOpenCount, openItemsCount } from "../open-count";
import { useModuleAllowed } from "../module-access";
import { PageHeader } from "../PageHeader";
import { href } from "../router";
import { useAssessment, useContent, useStore } from "../store";
import { DOC_NAME, stageName, useRealProject } from "../version-ui";

/**
 * Every value recorded as TBD (to be decided), with its best guess, owner, due date and note. A TBD is a commitment to find
 * a value out, not a value: the list is how the team keeps track of what is still to be decided.
 */
export function TbdPage() {
  const project = useStore((s) => s.project)!;
  const content = useContent();
  const a = useAssessment()!;
  const items = useMemo(() => tbdItems(content, project, a), [content, project, a]);
  // Today's date is read when the page is drawn: overdue is a statement about now, so it is never stored.
  const today = localDate();
  const summary = tbdSummary(items, today);
  // Stage-review items are open items too: they stay here until each one is ticked. They live in the real project's history, which a saved
  // version being viewed does not carry, so this reads the real project.
  const excipientAllowed = useModuleAllowed("excipient");
  const excipients = excipientAssessments(project);
  const real = useRealProject();
  const review = useMemo(() => (real ? openReviewItems(real) : []), [real]);

  return (
    <div className="stack-lg">
      {/* The same header as the other pages (breadcrumb, one purpose sentence, About this page). The page is called "Open items" in the menu
          and on Home, so that is its title; the longer words on what a TBD is sit behind "About this page", as on the other pages. */}
      <PageHeader
        title="Open items"
        purpose="Every value still to be decided, with its best guess, owner and due date."
        about={{
          art: "page-register",
          children: (
            <p>
              {TBD_DEFINITION} A best guess, when given, is compared as if it were established and every result that depends on it is labelled
              “Provisional — based on a TBD value”. A TBD cannot be verified.
            </p>
          ),
        }}
      />
      <p role="status" className="tbd-summary">
        <strong>{tbdSummaryText(summary)}</strong>
      </p>
      {review.length > 0 && (
        <section className="card stack" aria-labelledby="tbd-review-h" data-testid="tbd-stage-review">
          <h2 id="tbd-review-h">Stage review</h2>
          <p role="status" className="tbd-summary">
            <strong>
              {review.length} {review.length === 1 ? "item is" : "items are"} still to be reviewed after a change of the project stage.
            </strong>
          </p>
          <ul className="plain-list">
            {review.map(({ review: r, item }) => (
              <li key={`${r.id}-${item.key}`}>
                {DOC_NAME[item.doc]}: {item.title} <span className="muted">(after {r.fromStage ? `the change from ${stageName(r.fromStage)} to ${stageName(r.toStage)}` : `the stage was set to ${stageName(r.toStage)}`}, {r.versionLabel})</span>
              </li>
            ))}
          </ul>
          <p>
            <a href={href("/stage-review")}>Go to the stage review</a>
          </p>
        </section>
      )}
      {items.length === 0 ? (
        <Empty>No value is recorded as TBD.</Empty>
      ) : (
        <div className="table-scroll" role="region" aria-label="TBD values table" tabIndex={0}>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Side</th>
                <th scope="col">Question</th>
                <th scope="col">Best guess</th>
                <th scope="col">Owner</th>
                <th scope="col">Due</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.ref}>
                  <td>{i.sideText}</td>
                  <th scope="row">
                    <a href={href("/interview", { q: `${i.questionId}@${i.side}` })}>{i.attribute}</a>
                    <div className="small muted normal">{i.sectionTitle}</div>
                  </th>
                  <td>{i.bestGuess ?? <span className="muted">No best guess</span>}</td>
                  <td>{i.owner ?? <span className="muted">Not set</span>}</td>
                  <td>
                    {i.due ?? <span className="muted">Not set</span>}
                    {isOverdue(i.due, today) && <span className="tag tag-overdue">Overdue</span>}
                  </td>
                  <td>{i.note ?? <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {excipientAllowed && excipients.length > 0 && (
        // The same number as the assessment's own page and the list (excipientOpenCount), so every place says one count.
        <section className="card stack" aria-labelledby="tbd-excipient-h" data-testid="tbd-excipient">
          <h2 id="tbd-excipient-h">Excipient assessments</h2>
          <ul className="plain-list">
            {excipients.map((x) => (
              <li key={x.id}>
                <a href={href(EXCIPIENT_PATH, { excipient: x.id, tab: "open" })} data-testid="tbd-excipient-link">
                  {x.id}: {x.title}
                </a>
                : <span data-testid="tbd-excipient-count">{openItemsCount(excipientOpenCount(project, x))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

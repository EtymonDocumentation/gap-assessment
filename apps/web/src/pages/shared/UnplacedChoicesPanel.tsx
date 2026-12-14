import { UNPLACED_CHOICES, UNPLACED_LABEL, type UnplacedChoice, type UnplacedChoices } from "@gap/engine";

/** One piece of content the template has no heading for, and the heading "Put under the nearest heading" would use for it. */
export interface UnplacedItem {
  id: string;
  title: string;
  nearest: string;
}

/**
 * What happens to the sections a template's headings have no place for (ease-of-use pass 3, row 4). Shown before the Word download, for the TRD
 * and for the gap assessment alike. Nothing is chosen for the person: every section starts without an answer, and the download waits until each
 * has one. "Same for all" is a shortcut that fills them in on request; it is never applied by itself.
 */
export function UnplacedChoicesPanel({
  items,
  choices,
  onChoose,
  onChooseAll,
  idPrefix,
}: {
  items: readonly UnplacedItem[];
  choices: UnplacedChoices;
  onChoose: (id: string, choice: UnplacedChoice) => void;
  onChooseAll: (choice: UnplacedChoice) => void;
  idPrefix: string;
}) {
  if (items.length === 0) return null;
  const chosen = items.filter((i) => choices[i.id] !== undefined).length;
  const left = items.length - chosen;
  return (
    <section className="card stack" aria-labelledby={`${idPrefix}-unplaced-h`} data-testid={`${idPrefix}-unplaced`}>
      <h3 id={`${idPrefix}-unplaced-h`}>
        {items.length} {items.length === 1 ? "section has" : "sections have"} no heading in your template
      </h3>
      <p className="small">
        Choose what happens to {items.length === 1 ? "it" : "each one"} in the Word file. Nothing is left out unless you choose that. Your choice is remembered for this template and this document, and you can change it here at any time.
      </p>
      <p className="small" role="status" aria-live="polite" data-testid={`${idPrefix}-unplaced-status`}>
        {left === 0 ? "All chosen." : `${chosen} of ${items.length} chosen. ${left} still ${left === 1 ? "needs" : "need"} a choice.`}
      </p>
      {items.length > 1 && (
        <div className="row wrap" role="group" aria-label="Same for all sections">
          <span className="small">Same for all:</span>
          {UNPLACED_CHOICES.map((c) => (
            <button key={c} type="button" className="btn small" data-testid={`${idPrefix}-unplaced-all-${c}`} onClick={() => onChooseAll(c)}>
              {UNPLACED_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      <ul className="plain-list stack" style={{ listStyle: "none", paddingLeft: 0 }}>
        {items.map((i) => (
          <li key={i.id}>
            <fieldset className="fs stack" data-testid={`${idPrefix}-unplaced-${i.id}`}>
              <legend>{i.title}</legend>
              {UNPLACED_CHOICES.map((c) => (
                <label key={c} className="check">
                  <input type="radio" name={`${idPrefix}-unplaced-${i.id}`} value={c} checked={choices[i.id] === c} data-testid={`${idPrefix}-unplaced-${i.id}-${c}`} onChange={() => onChoose(i.id, c)} />
                  <span>
                    {UNPLACED_LABEL[c]}
                    {c === "end" && <span className="muted small"> (under "Additional content")</span>}
                    {c === "nearest" && <span className="muted small"> ({i.nearest})</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
    </section>
  );
}

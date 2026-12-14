import { PracticeProjectDelete } from "../project/NewProjectDialog";
import { samplingImportSynonyms } from "@gap/content";
import {
  aiRowFields,
  aiRowsOf,
  applySamplingImport,
  checkSamplingValue,
  CONFIDENCE_LABEL,
  currentPointText,
  ADDED_STEP_NOTE,
  HOW_MATCHING_WORKS,
  importSummaryText,
  isNewStepName,
  MATCH_NEW,
  SAMPLING_COLUMN_LABEL,
  SAMPLING_COLUMNS,
  SamplingImportError,
  samplingAiCounts,
  samplingAiCountText,
  samplingCounts,
  samplingFileSummary,
  stepNamesFor,
  suggestMatch,
  unitOpLabels,
  type SamplingColumn,
  type SamplingDecisions,
  type SamplingField,
  type SamplingExtra,
  type SamplingImportSession,
  type SamplingMatches,
  type SamplingRow,
} from "@gap/engine";
import { SAMPLING_TYPES } from "@gap/process-model";
import { TYPE_LABEL } from "@gap/sampling";
import { Fragment, useMemo, useRef, useState } from "react";
import { EXAMPLE_SAMPLING_FILE, EXAMPLE_SAMPLING_URL } from "../../ai-example";
import { Empty } from "../../components";
import { PageHeader } from "../../PageHeader";
import { holdSamplingImport, useHeldSamplingImport } from "../../sampling-import-store";
import { href, navigate } from "../../router";
import * as api from "../../server/api";
import { SERVER_MODE } from "../../server/mode";
import { StageChangeButton, useProjectStage } from "../../stage-ui";
import { useContent, useStore } from "../../store";
import { ImportDocPane } from "../shared/ImportDocPane";
import { AiTag } from "../trd/TrdImportFields";
import { SamplingFormButton, SamplingUploadButton } from "./SamplingUploadButton";

/**
 * The review screen of "Upload a sampling plan" (levels 1 to 3). One ROW per sampling point, six values in it (step, attribute, test,
 * amount, timing, type). Nothing reaches a plan until it is accepted here; what nobody accepts stays open. On a phone every row stacks
 * into one short block, and the document it was read from sits below the rows.
 */

type Target = "" | "new" | string;

interface Done {
  planId: string;
  text: string;
  detail: string;
  /** More result lines (batches, parties, steps added from the upload, values the plan had already). */
  more: string[];
  warnings: string[];
  copy: string;
}

export function SamplingImportPage() {
  const held = useHeldSamplingImport();
  if (!held) {
    return (
      <div className="stack-lg">
        <PageHeader title="Upload a sampling plan" purpose="Read a sampling plan you already have, check what was found, and make it a plan of this project." />
        <section className="card stack" data-testid="import-none">
          <Empty>No file is open. Choose a sampling plan file to start.</Empty>
          <div className="row wrap">
            <SamplingUploadButton testId="import-upload" />
          </div>
        </section>
      </div>
    );
  }
  return <Review key={held.session.fileName + held.file.size} session={held.session} file={held.file} />;
}

const closeUpload = () => {
  holdSamplingImport(null);
  navigate("/sampling");
};

function Review({ session, file }: { session: SamplingImportSession; file: File }) {
  const project = useStore((s) => s.project)!;
  const update = useStore((s) => s.update);
  const content = useContent();
  const { stage } = useProjectStage();
  const plans = project.sampling.plans;
  const [decisions, setDecisions] = useState<SamplingDecisions>({});
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [target, setTarget] = useState<Target>(plans.length === 0 ? "new" : "");
  const [title, setTitle] = useState("");
  const [keepCopy, setKeepCopy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [bulk, setBulk] = useState("");
  // Update only: which point of the plan each uploaded row is, as the person confirmed it (a point ID or "new"). Nothing is guessed for them.
  const [matches, setMatches] = useState<SamplingMatches>({});
  // AI points the person rejected (example reading only). Not a decision: a rejected field has no value, so the point is not added.
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  // The document as read is long and is only needed to check a value, so it starts closed on every screen: what needs a decision comes first.
  const [docOpen, setDocOpen] = useState(false);
  const docPane = useRef<HTMLDivElement>(null);

  const updating = target !== "" && target !== "new" ? plans.find((p) => p.id === target) : undefined;
  const labels = useMemo(() => unitOpLabels(content, project), [content, project]);
  const counts = useMemo(() => samplingCounts(session, decisions), [session, decisions]);
  const byId = useMemo(() => new Map(session.fields.map((f) => [f.id, f])), [session]);
  const stepNames = useMemo(() => stepNamesFor(content, project, updating), [content, project, updating]);
  const fieldsOf = (n: number) => SAMPLING_COLUMNS.map((c) => session.fields.find((f) => f.row === n && f.column === c)!);

  const extras = session.extras ?? [];
  const fileRows = session.rows.filter((r) => !r.ai);
  const fileSummary = useMemo(() => samplingFileSummary(session), [session]);
  /** The suggested match of an uploaded row (update mode): shown, never applied until the person confirms it. */
  const suggestionOf = (n: number) => (updating ? suggestMatch(updating, session, session.rows.find((r) => r.n === n)!, labels, project.meta.id) : undefined);
  /** The point of the plan the person confirmed for a row, if it is one (not "New point", not undecided). */
  const matchedPoint = (n: number) => (updating && matches[n] && matches[n] !== MATCH_NEW ? updating.points.find((p) => p.id === matches[n]) : undefined);
  const unmatchedRows = updating ? fileRows.filter((r) => !matches[r.n]) : [];
  /** A row can have its values accepted once it is matched (update mode); a new plan has no matching to do. */
  const rowReady = (n: number) => !updating || !!matches[n];
  const chooseMatch = (n: number, value: string) =>
    setMatches((m) => {
      const x = { ...m };
      if (value) x[n] = value;
      else delete x[n];
      return x;
    });
  /** A row with several equally good points has no suggestion: the person has to choose it. */
  const suggestible = unmatchedRows.filter((r) => !suggestionOf(r.n)?.ambiguous);
  const acceptSuggestions = () => {
    setMatches((m) => {
      const x = { ...m };
      for (const r of suggestible) x[r.n] = suggestionOf(r.n)?.pointId ?? MATCH_NEW;
      return x;
    });
    setBulk(`${suggestible.length} ${suggestible.length === 1 ? "match" : "matches"} confirmed as suggested.`);
  };

  /** What the plan says now for a field (update mode): the point the person matched the row to. */
  const nowOf = (f: SamplingField) => {
    if (!updating || f.column === "title") return undefined;
    return currentPointText(updating, matchedPoint(f.row), f.column, labels);
  };
  /** A suggestion can be taken in bulk when it is readable, not decided yet, the row is matched (update), and it would not replace something the plan already says. */
  const bulkable = (f: SamplingField, kinds: ("exact" | "matched")[]): boolean => {
    if (decisions[f.id] || f.change || f.unreadable || f.value === "" || !kinds.includes(f.confidence as "exact" | "matched")) return false;
    if (f.column !== "title" && !rowReady(f.row)) return false;
    const now = nowOf(f);
    return !now || !now.exists || now.text === "" ;
  };
  const openExtras = extras.filter((e) => !decisions[e.id]);
  const exactFields = session.fields.filter((f) => bulkable(f, ["exact"]));
  const exactCount = exactFields.length + (session.level === 1 ? openExtras.length : 0);
  /** What is found but cannot be taken in one press (it needs a look), so the count of values found and the count of the button agree in words. */
  const foundOpen = session.fields.filter((f) => !decisions[f.id] && !f.change && f.value !== "").length;
  const pressable = session.level === 3 ? session.fields.filter((f) => bulkable(f, ["matched"])).length : exactFields.length;
  const matchedIn = (block: number) => session.fields.filter((f) => f.table === block && bulkable(f, ["matched"]));

  const unreject = (ids: string[]) =>
    setRejected((r) => {
      if (!ids.some((id) => r.has(id))) return r;
      const n = new Set(r);
      ids.forEach((id) => n.delete(id));
      return n;
    });
  const set = (id: string, value: string) => {
    unreject([id]);
    setDecisions((d) => ({ ...d, [id]: { value } }));
  };
  const clear = (id: string) => {
    unreject([id]);
    setDecisions((d) => {
      const n = { ...d };
      delete n[id];
      return n;
    });
  };
  /** An AI point is accepted or rejected as a whole row: one Accept writes all its values, one Reject drops them all. */
  const acceptAi = (fs: SamplingField[]) => {
    unreject(fs.map((f) => f.id));
    setDecisions((d) => ({ ...d, ...Object.fromEntries(fs.map((f) => [f.id, { value: f.value }])) }));
  };
  const rejectAi = (fs: SamplingField[]) => {
    setDecisions((d) => {
      const n = { ...d };
      fs.forEach((f) => delete n[f.id]);
      return n;
    });
    setRejected((r) => new Set([...r, ...fs.map((f) => f.id)]));
  };
  const clearAi = (fs: SamplingField[]) => {
    unreject(fs.map((f) => f.id));
    setDecisions((d) => {
      const n = { ...d };
      fs.forEach((f) => delete n[f.id]);
      return n;
    });
  };
  const take = (fs: SamplingField[]) => setDecisions((d) => ({ ...d, ...Object.fromEntries(fs.map((f) => [f.id, { value: f.value }])) }));
  const takeExtras = (es: SamplingExtra[]) => setDecisions((d) => ({ ...d, ...Object.fromEntries(es.map((e) => [e.id, { value: e.text }])) }));
  /** "Accept all exact": the values, the batches, the reason and the parties, and the title (also written into the title box, so it is not left empty). */
  function acceptAllExact() {
    const fs = exactFields;
    take(fs);
    if (session.level === 1) takeExtras(openExtras);
    const t = fs.find((f) => f.column === "title");
    if (t && !title.trim()) setTitle(t.value);
    const n = fs.length + (session.level === 1 ? openExtras.length : 0);
    setBulk(`${n} exact ${n === 1 ? "value" : "values"} accepted.`);
  }
  function goToEnd() {
    const el = document.getElementById("import-make-h");
    el?.scrollIntoView({ block: "start" });
    el?.focus();
  }

  function saveEdit() {
    if (!editing) return;
    const f = byId.get(editing.id)!;
    const text = editing.text.replace(/\s+/g, " ").trim();
    const why = f.column === "title" ? undefined : checkSamplingValue(f.column, text, samplingImportSynonyms);
    if (why) return setError(`${f.label}: ${why}`);
    setError("");
    if (text) set(f.id, text);
    else clear(f.id);
    setEditing(null);
  }

  function takeText(text: string) {
    if (!picking) return;
    const f = byId.get(picking)!;
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const why = f.column === "title" ? undefined : checkSamplingValue(f.column, clean, samplingImportSynonyms);
    if (why) setError(`${f.label}: ${why}`);
    else {
      setError("");
      set(picking, clean);
    }
    setPicking(null);
  }

  function showInDocument(id: string) {
    const key = session.fieldCells[id]?.[0];
    setDocOpen(true);
    requestAnimationFrame(() => {
      const el = key ? document.getElementById(`imp-cell-${key.replace(/:/g, "-")}`) : null;
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    });
  }
  function showTable(block: number) {
    setDocOpen(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`imp-table-${block}`);
      el?.scrollIntoView({ block: "start" });
      el?.focus();
    });
  }

  function submit() {
    setError("");
    if (!target) return setError("Choose whether this makes a new sampling plan or updates one of this project's plans.");
    const newTitle = title.trim() || decisions["sampling.title"]?.value || "";
    if (target === "new" && !newTitle) return setError("Give the new plan a title, or use the title from the file.");
    let result: ReturnType<typeof applySamplingImport> | undefined;
    const err = update((p, actor) => {
      try {
        result = applySamplingImport(p, session, decisions, { actor, content, syn: samplingImportSynonyms, target: target === "new" ? { kind: "new", title: newTitle } : { kind: "update", planId: target }, matches });
      } catch (e) {
        if (e instanceof SamplingImportError) throw new Error(e.message);
        throw e;
      }
      return result.project;
    }, `Sampling plan imported from ${session.fileName}`);
    if (err || !result) return setError(err || "The sampling plan could not be made.");
    const r = result;
    const pts = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;
    const more: string[] = [];
    const ex = r.extras;
    const exText = [ex.batches ? `${ex.batches} ${ex.batches === 1 ? "batch" : "batches"}` : "", ex.rationale ? "the reason for the number of batches" : "", ex.parties ? `${ex.parties} responsible ${ex.parties === 1 ? "party" : "parties"}` : ""].filter(Boolean);
    if (exText.length) more.push(`Also put into the plan: ${exText.join(", ")}.`);
    if (r.stepsAdded.length) more.push(`Process ${r.stepsAdded.length === 1 ? "step" : "steps"} added from your upload: ${r.stepsAdded.join(", ")}. ${r.stepsAdded.length === 1 ? "It is" : "They are"} marked "${ADDED_STEP_NOTE}" in the plan's step list.`);
    if (r.same > 0) more.push(`${r.same} ${r.same === 1 ? "value was" : "values were"} the same as the plan already had.`);
    const finish = (copy: string) =>
      setDone({ planId: r.planId, text: importSummaryText(r.counts, session.level), detail: updating ? `${pts(r.updated)} updated, ${pts(r.added)} added.` : `${pts(r.added)} added.`, more, warnings: r.warnings, copy });
    if (SERVER_MODE && keepCopy) {
      api.uploadMyFile(file, "", () => undefined).done.then(
        () => finish("A copy of the file was kept in My files."),
        (e: Error) => finish(`The copy could not be kept in My files: ${e.message}`),
      );
    } else finish("");
  }

  if (done) {
    return (
      <div className="stack-lg">
        <PageHeader title="Upload a sampling plan" purpose="Done. The sampling plan is part of this project now." />
        <section className="card stack" data-testid="import-done" aria-labelledby="import-done-h">
          <h2 id="import-done-h">Sampling plan {done.planId}</h2>
          <p data-testid="import-summary" role="status">
            {done.text}
          </p>
          <p data-testid="import-added">{done.detail}</p>
          {done.more.map((m) => (
            <p key={m} data-testid="import-more">
              {m}
            </p>
          ))}
          {done.copy && <p className="small">{done.copy}</p>}
          {session.aiExample && <PracticeProjectDelete />}
          {done.warnings.length > 0 && (
            <div className="notice" data-testid="import-warnings">
              <strong>Left open:</strong>
              <ul className="plain-list">
                {done.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="row wrap">
            <a className="btn primary" href={href("/sampling", { plan: done.planId })} data-testid="import-open-plan">
              Open the sampling plan
            </a>
          </div>
          {!stage && (
            <div className="notice stack" data-testid="import-stage-question">
              <p>
                <strong>What stage is this project at?</strong> Some points are only taken in PPQ, so the plan follows the stage, and it is not set yet. Nothing is chosen for you.
              </p>
              <div>
                <StageChangeButton className="btn" label="Set the project stage">
                  Set the project stage
                </StageChangeButton>
              </div>
            </div>
          )}
          <div>
            <button type="button" className="btn ghost" onClick={closeUpload}>
              Close this upload
            </button>
          </div>
        </section>
      </div>
    );
  }

  const titleField = session.title;
  const titleDecided = decisions[titleField.id]?.value;

  function renderCell(f: SamplingField) {
    const decided = decisions[f.id];
    const now = nowOf(f);
    const isEditing = editing?.id === f.id;
    const col = f.column as SamplingColumn;
    const headLabel = SAMPLING_COLUMN_LABEL[col];
    if (isEditing) {
      const common = { id: `edit-${f.id}`, value: editing.text, onChange: (e: { target: { value: string } }) => setEditing({ id: f.id, text: e.target.value }) };
      return (
        <td data-label={headLabel} className="sp-import-cell">
          <label className="visually-hidden" htmlFor={common.id}>
            {headLabel}, row {f.row}
          </label>
          {col === "type" ? (
            <select {...common} data-testid="import-edit-input">
              <option value="">(choose a study type)</option>
              {SAMPLING_TYPES.map((k) => (
                <option key={k} value={TYPE_LABEL[k]}>
                  {TYPE_LABEL[k]}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input type="text" {...common} list={col === "step" ? "import-step-names" : undefined} data-testid="import-edit-input" />
            </>
          )}
          <span className="import-actions">
            <button type="button" className="btn small" onClick={saveEdit} data-testid="import-edit-save">
              Save
            </button>
            {session.level === 3 && (
              <button
                type="button"
                className="btn small ghost"
                onClick={() => {
                  setEditing(null);
                  setPicking(f.id);
                  setDocOpen(true);
                  docPane.current?.scrollIntoView({ block: "start" });
                }}
              >
                Pick from document
              </button>
            )}
            <button type="button" className="btn small ghost" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </span>
        </td>
      );
    }
    if (f.change) {
      const state = decided === undefined ? "" : decided.value === "" ? "Kept the plan's value" : "Taken from the file";
      return (
        <td data-label={headLabel} className="sp-import-cell import-changed" data-testid="import-changed">
          <span className="tag status-partial status">{CONFIDENCE_LABEL.changed}</span>
          <span className="import-value">
            <span className="import-old">{f.change.old || "(empty)"}</span> <span className="import-new">{f.change.new || "(empty)"}</span>
          </span>
          {f.unreadable && <span className="import-cell-state">{f.unreadable}</span>}
          {state && <span className="import-cell-state" data-testid="import-state">{state}</span>}
          <span className="import-actions">
            <button type="button" className="btn small" disabled={!!f.unreadable || !rowReady(f.row)} onClick={() => set(f.id, f.change!.new)} aria-label={`Use the file's ${headLabel}, row ${f.row}`} data-testid="import-use-file">
              Use the file's
            </button>
            <button type="button" className="btn small ghost" onClick={() => set(f.id, "")} aria-label={`Keep the plan's ${headLabel}, row ${f.row}`} data-testid="import-keep">
              Keep the plan's
            </button>
            <button type="button" className="btn small ghost" onClick={() => setEditing({ id: f.id, text: f.change!.new })} aria-label={`Edit ${headLabel}, row ${f.row}`}>
              Edit
            </button>
            {decided !== undefined && (
              <button type="button" className="btn small ghost" onClick={() => clear(f.id)}>
                Undo
              </button>
            )}
          </span>
        </td>
      );
    }
    const shown = decided?.value ?? f.value;
    return (
      <td data-label={headLabel} className="sp-import-cell" data-testid={`import-cell-${col}`}>
        <span className="import-value">{shown || <span className="muted">TBD</span>}</span>
        <span className="import-word">
          <span className="tag">{decided ? (decided.value === f.value ? "Accepted" : "Accepted (edited)") : f.value ? CONFIDENCE_LABEL[f.confidence] : CONFIDENCE_LABEL.not_found}</span>
        </span>
        {col === "step" && shown && target !== "" && isNewStepName(updating, labels, shown) && (
          <span className="import-cell-state" data-testid="import-new-step">
            Not a process step of this project yet. If you accept it, the plan gets a new process step with this name ("{ADDED_STEP_NOTE}").
          </span>
        )}
        {!decided && f.unreadable && <span className="import-cell-state">Cannot be taken as it stands: {f.unreadable}</span>}
        {!decided && f.notUsedWhy && <span className="import-cell-state" data-testid="import-not-used-why">{f.notUsedWhy}</span>}
        {now?.exists && now.text !== "" && now.text !== shown && <span className="import-cell-state">The plan has: {now.text}</span>}
        {now?.exists && now.text !== "" && now.text === shown && <span className="import-cell-state">Same as the plan</span>}
        <span className="import-actions">
          {decided ? (
            <button type="button" className="btn small ghost" onClick={() => clear(f.id)} aria-label={`Undo ${headLabel}, row ${f.row}`}>
              Undo
            </button>
          ) : (
            <>
              {f.value !== "" && (
                <button type="button" className="btn small" disabled={!!f.unreadable || !rowReady(f.row)} onClick={() => set(f.id, f.value)} aria-label={`Accept ${headLabel}, row ${f.row}: ${f.value}`} data-testid="import-accept">
                  Accept
                </button>
              )}
              <button type="button" className="btn small ghost" onClick={() => setEditing({ id: f.id, text: f.value })} aria-label={f.value ? `Edit ${headLabel}, row ${f.row}` : `Type a value for ${headLabel}, row ${f.row}`}>
                {f.value ? "Edit" : "Type a value"}
              </button>
              {session.fieldCells[f.id] && (
                <button type="button" className="btn small ghost" onClick={() => showInDocument(f.id)} aria-label={`Show ${headLabel}, row ${f.row} in the document`}>
                  Show
                </button>
              )}
            </>
          )}
        </span>
      </td>
    );
  }

  return (
    <div className="stack-lg" data-testid="import-review">
      <PageHeader
        title={session.aiExample ? "AI reading of an example sampling plan" : "Upload a sampling plan"}
        purpose={`Check what was read from ${session.fileName}. Nothing goes into a plan until you accept it; what you leave alone stays open.`}
      />
      {session.aiExample && (
        <section className="notice stack" aria-labelledby="import-ai-banner-h" data-testid="import-ai-banner">
          <h2 id="import-ai-banner-h" className="small">
            Example of AI reading
          </h2>
          <p>These suggestions were recorded in advance for this example file. No AI reads your own files yet. Check each suggestion against its quote before you accept it.</p>
          <p>
            <a href={EXAMPLE_SAMPLING_URL} download={EXAMPLE_SAMPLING_FILE} data-testid="import-ai-download">
              Download the example sampling plan (Word)
            </a>
          </p>
        </section>
      )}
      <section className="card stack import-summary-bar" aria-labelledby="import-bar-h" data-testid="import-summary-bar">
        <h2 id="import-bar-h">Your progress</h2>
        <p role="status" aria-live="polite" data-testid="import-live-summary">
          {importSummaryText(counts, session.level)}
        </p>
        <p data-testid="import-needs">
          <strong>Needs a decision:</strong>{" "}
          {[
            updating && unmatchedRows.length > 0 ? `${unmatchedRows.length} of ${fileRows.length} rows still need a match to a point of the plan` : "",
            counts.open > 0 ? `${counts.open} ${counts.open === 1 ? "value" : "values"} still open` : "",
            plans.length > 0 && target === "" ? "what this upload should do (make a new plan, or update one)" : "",
          ]
            .filter(Boolean)
            .join("; ") || "nothing, you can go on."}
        </p>
        <div className="row wrap">
          <button type="button" className="btn primary" onClick={goToEnd} data-testid="import-go-end">
            Go to the end: {updating ? `Update ${updating.id}` : "Make the sampling plan"}
          </button>
        </div>
      </section>
      {plans.length > 0 && (
        <section className="card stack" aria-labelledby="import-target-h" data-testid="import-target">
          <h2 id="import-target-h">What should this upload do?</h2>
          <fieldset className="stack">
            <legend>This project already has {plans.length === 1 ? "a sampling plan" : "sampling plans"}.</legend>
            <label className="check">
              <input type="radio" name="import-target" checked={target === "new"} onChange={() => setTarget("new")} data-testid="import-target-new" />
              <span>Make a new sampling plan</span>
            </label>
            {plans.map((p) => (
              <label key={p.id} className="check">
                <input type="radio" name="import-target" checked={target === p.id} onChange={() => setTarget(p.id)} data-testid={`import-target-${p.id}`} />
                <span>
                  Update {p.id}: {p.title}
                </span>
              </label>
            ))}
          </fieldset>
        </section>
      )}
      <section className="card stack" aria-labelledby="import-what-h">
        <h2 id="import-what-h">What was read</h2>
        <p data-testid="import-read-as">{session.readAs}</p>
        <p className="muted small" data-testid="import-explain">
          {session.aiExample
            ? "Rows marked Matched come from fixed word rules (no AI): check each against the document, then accept it, edit it, or pick another value from the document. The AI suggestions are listed after them, one card per sampling point."
            : session.level === 3
            ? "Each row below is one sampling point found in your document. Every value marked Matched is a suggestion from fixed word rules (no AI): check it against the document, then accept it, edit it, or pick another value from the document. Not found means nothing was recognised and the value stays open."
            : "Each row below is one sampling point. Accept a value, edit it, or leave it open. The word under a value says how sure the reading is: Exact (read straight from our own data), or Changed in Word (somebody typed over it in the file)."}
        </p>
        {session.aiExample && (
          <>
            <p data-testid="import-ai-count">
              <strong>{samplingAiCountText(samplingAiCounts(session))}</strong>
            </p>
            <p className="muted small">"Accept all" skips them: accept or reject each one.</p>
          </>
        )}
        <p className="small" data-testid="import-legend">
          <strong>Exact</strong> means read straight from the data stored in the file. <strong>Matched</strong> means found by fixed word rules, so check it. <strong>Not found</strong> means nothing was recognised, so the value stays open.
        </p>
        <div className="import-found-grid" data-testid="import-file-summary">
          <div data-testid="import-found">
            <h3>Found in your file</h3>
            <ul className="plain-list">
              {fileSummary.found.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
          <div data-testid="import-not-read">
            <h3>Not read from your file</h3>
            <ul className="plain-list">
              {fileSummary.notRead.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
        {session.notUsed.length > 0 && (
          <details className="notice import-not-used" open={session.notUsed.length <= 2} data-testid="import-not-used">
            <summary>
              <strong>Not used yet ({session.notUsed.length}):</strong> things in your document that were not put into the plan
            </summary>
            <ul className="plain-list">
              {session.notUsed.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </details>
        )}
        {session.level === 3 && (session.matchedTables?.length ?? 0) > 0 && (
          <details className="stack" open={session.matchedTables!.length <= 3} data-testid="import-matched-tables">
            <summary>
              <strong>Tables with matches ({session.matchedTables!.length})</strong>
            </summary>
            <p className="muted small">Look at the table in your document, then accept everything matched in it with one press, or accept value by value below.</p>
            <ul className="plain-list import-table-list">
              {session.matchedTables!.map((t) => {
                const n = matchedIn(t.block).length;
                return (
                  <li key={t.block} className="row wrap" data-testid="import-matched-table">
                    <span>{t.label}</span>
                    {n > 0 && (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          take(matchedIn(t.block));
                          setBulk(`${n} matched ${n === 1 ? "value" : "values"} from ${t.label} accepted.`);
                        }}
                        aria-label={`Accept all matched in this table (${n}): ${t.label}`}
                        data-testid="import-accept-table"
                      >
                        Accept all matched in this table ({n})
                      </button>
                    )}
                    <button type="button" className="btn small ghost" onClick={() => showTable(t.block)} aria-label={`Show table: ${t.label}`}>
                      Show table
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
        <div className="row wrap">
          {session.level !== 3 && exactCount > 0 && (
            <button
              type="button"
              className="btn"
              onClick={acceptAllExact}
              data-testid="import-accept-exact"
            >
              Accept all exact ({exactCount})
            </button>
          )}
          <span role="status" aria-live="polite" className="small" data-testid="import-bulk-status">
            {bulk}
          </span>
        </div>
        {foundOpen > pressable && (
          <p className="muted small" data-testid="import-count-note">
            {foundOpen} {foundOpen === 1 ? "value was" : "values were"} found in your file, and {pressable} can be accepted with one press. The other {foundOpen - pressable} need you to look at them one by one: {updating ? "the row is not matched to a point of the plan yet, " : ""}the plan already has a different value, or the value cannot be taken as it stands.
          </p>
        )}
      </section>

      <div className="import-panes sp-import-panes">
        <section className="import-fields stack" aria-labelledby="import-fields-h" data-testid="import-fields">
          <h2 id="import-fields-h">Sampling points</h2>
          {extras.length > 0 && (
            <div className="stack" data-testid="import-extras">
              <h3>Batches, reason and responsible parties</h3>
              <p className="muted small">These are not sampling points. They come from the data stored in your file. Accept each one, or use "Accept all exact". {updating ? "One the plan already has is counted as the same and is not added twice." : ""}</p>
              <div className="table-scroll" role="region" aria-label="Batches, reason and responsible parties read from the file" tabIndex={0}>
                <table className="data sp-import-table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">What the file says</th>
                      <th scope="col">Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {extras.map((e) => {
                      const ok = !!decisions[e.id];
                      return (
                        <tr key={e.id} data-testid="import-extra">
                          <th scope="row" data-label="Item">
                            {e.label}
                          </th>
                          <td data-label="What the file says" className="sp-import-cell">
                            <span className="import-value">{e.text}</span>
                            <span className="import-word">
                              <span className="tag">{ok ? "Accepted" : CONFIDENCE_LABEL.exact}</span>
                            </span>
                          </td>
                          <td data-label="Decision" className="sp-import-cell">
                            {ok ? (
                              <button type="button" className="btn small ghost" onClick={() => clear(e.id)} aria-label={`Undo ${e.label}`}>
                                Undo
                              </button>
                            ) : (
                              <button type="button" className="btn small" onClick={() => takeExtras([e])} aria-label={`Accept ${e.label}: ${e.text}`} data-testid="import-extra-accept">
                                Accept
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {updating && fileRows.length > 0 && (
            <div className="stack" data-testid="import-matching">
              <h3>Which point of {updating.id} is each row?</h3>
              <p className="small" data-testid="import-how-matching">
                {HOW_MATCHING_WORKS}
              </p>
              {suggestible.length > 0 && (
                <div>
                  <button type="button" className="btn" onClick={acceptSuggestions} data-testid="import-accept-suggestions">
                    Accept all suggestions ({suggestible.length})
                  </button>
                </div>
              )}
            </div>
          )}
          {session.rows.filter((r) => !r.ai).length === 0 ? (
            <Empty>No sampling point was found. Use "Not used yet" above to see why, or fill in the blank sampling plan form.</Empty>
          ) : (
            <div className="table-scroll" role="region" aria-label="Sampling points read from the file" tabIndex={0}>
              <table className="data sp-import-table" data-testid="import-rows">
                <thead>
                  <tr>
                    <th scope="col">Point</th>
                    {updating && <th scope="col">Which point of the plan</th>}
                    {SAMPLING_COLUMNS.map((c) => (
                      <th key={c} scope="col">
                        {SAMPLING_COLUMN_LABEL[c]}
                      </th>
                    ))}
                    <th scope="col">Whole row</th>
                  </tr>
                </thead>
                <tbody>
                  {session.rows.filter((r) => !r.ai).map((r) => {
                    const fs = fieldsOf(r.n);
                    const takeKinds: ("exact" | "matched")[] = session.level === 3 ? ["matched"] : ["exact"];
                    const rowTake = fs.filter((f) => bulkable(f, takeKinds));
                    return (
                      <tr key={r.n} data-testid="import-row">
                        <th scope="row" className="sp-import-point" data-label="Point" title={r.where}>
                          {r.label}
                          {r.where && <span className="import-cell-state sp-import-where">{r.where}</span>}
                        </th>
                        {updating && (() => {
                          const sg = suggestionOf(r.n)!;
                          const chosen = matches[r.n];
                          return (
                            <td data-label="Which point of the plan" className="sp-import-cell" data-testid="import-match">
                              <span className="import-value" data-testid="import-match-suggestion">
                                {sg.ambiguous ? "No suggestion" : `Suggested: ${sg.pointId ?? "New point"}`} <span className="import-cell-state">({sg.why})</span>
                              </span>
                              <label className="visually-hidden" htmlFor={`match-${r.n}`}>
                                Point of the plan for {r.label}
                              </label>
                              <select id={`match-${r.n}`} value={chosen ?? ""} onChange={(e) => chooseMatch(r.n, e.target.value)} data-testid="import-match-select">
                                <option value="">(not confirmed yet)</option>
                                <option value={MATCH_NEW}>New point</option>
                                {updating.points.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.id}: {p.attribute || "no name"}
                                  </option>
                                ))}
                              </select>
                              <span className="import-cell-state" data-testid="import-match-state">
                                {chosen ? (chosen === MATCH_NEW ? "Confirmed: a new point is added." : `Confirmed: ${chosen} is updated.`) : "Confirm the match, then accept the values."}
                              </span>
                              {!chosen && !sg.ambiguous && (
                                <span className="import-actions">
                                  <button type="button" className="btn small" onClick={() => chooseMatch(r.n, sg.pointId ?? MATCH_NEW)} aria-label={`Accept suggestion for ${r.label}: ${sg.pointId ?? "New point"}`} data-testid="import-match-accept">
                                    Accept suggestion
                                  </button>
                                </span>
                              )}
                            </td>
                          );
                        })()}
                        {fs.map((f) => (
                          <Fragment key={f.id}>{renderCell(f)}</Fragment>
                        ))}
                        <td data-label="Whole row" className="sp-import-cell">
                          {rowTake.length > 0 && (
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => {
                                take(rowTake);
                                setBulk(`${rowTake.length} ${rowTake.length === 1 ? "value" : "values"} of ${r.label} accepted.`);
                              }}
                              aria-label={`Accept row (${rowTake.length}): ${r.label}`}
                              data-testid="import-accept-row"
                            >
                              Accept row ({rowTake.length})
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {aiRowsOf(session).length > 0 && (
            <div className="stack import-ai-list" data-testid="import-ai-cards">
              <h3>AI suggestions</h3>
              {aiRowsOf(session).map((r) => {
                const fs = aiRowFields(session, r);
                const open = fs.filter((f) => f.value !== "");
                const decided = open.every((f) => decisions[f.id] !== undefined);
                const someDecided = open.some((f) => decisions[f.id] !== undefined);
                const isRejected = !someDecided && open.every((f) => rejected.has(f.id));
                const state = decided ? "Accepted" : isRejected ? "Rejected" : someDecided ? "Part accepted" : "Not accepted yet";
                const title = `${fs[0]!.value}: ${fs[1]!.value || fs[2]!.value || "sampling point"}`;
                const shown = open.find((f) => session.fieldCells[f.id]?.length);
                return (
                  <div key={r.n} className="import-ai" data-testid="import-ai" data-state={decided ? "accepted" : isRejected ? "rejected" : "open"}>
                    <p className="import-ai-head">
                      <AiTag /> <strong>{title}</strong>
                    </p>
                    <dl className="sp-ai-dl" data-testid="import-ai-value">
                      {fs.map((f) => (
                        <Fragment key={f.id}>
                          <dt>{f.label}</dt>
                          <dd>{f.value || "TBD"}</dd>
                        </Fragment>
                      ))}
                    </dl>
                    <p className="import-ai-status">
                      <span className="tag status import-ai-state" data-testid="import-ai-state">
                        {state}
                      </span>
                    </p>
                    {r.ai!.quotes.map((q) => (
                      <blockquote key={q} className="import-ai-quote" data-testid="import-ai-quote">
                        {q}
                      </blockquote>
                    ))}
                    <p className="small muted import-ai-why" data-testid="import-ai-why">
                      {r.ai!.where}. {r.ai!.why}
                    </p>
                    <div className="row wrap">
                      {!decided && (
                        <button type="button" className="btn small" aria-label={`Accept the AI suggestion: ${title}`} onClick={() => acceptAi(open)} data-testid="import-ai-accept">
                          Accept
                        </button>
                      )}
                      {!decided && !isRejected && (
                        <button type="button" className="btn small" aria-label={`Reject the AI suggestion: ${title}`} onClick={() => rejectAi(open)} data-testid="import-ai-reject">
                          Reject
                        </button>
                      )}
                      {(decided || someDecided || isRejected) && (
                        <button type="button" className="btn small ghost" aria-label={`Undo: ${title}`} onClick={() => clearAi(open)} data-testid="import-ai-undo">
                          Undo
                        </button>
                      )}
                      {shown && (
                        <button type="button" className="btn small ghost" aria-label={`Show the passage in the document: ${title}`} onClick={() => showInDocument(shown.id)} data-testid="import-ai-show">
                          Show the passage in the document
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <datalist id="import-step-names">
            {stepNames.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </section>

        <ImportDocPane
          blocks={session.blocks}
          cellFields={session.cellFields}
          anyChanged={(ids) => ids.some((id) => byId.get(id)?.change)}
          picking={picking ? `${SAMPLING_COLUMN_LABEL[byId.get(picking)!.column as SamplingColumn] ?? "title"}, ${byId.get(picking)!.row ? `row ${byId.get(picking)!.row}` : "plan title"}` : null}
          onTake={takeText}
          onCancelPick={() => setPicking(null)}
          open={docOpen}
          setOpen={setDocOpen}
          innerRef={docPane}
        />
      </div>

      <section className="card stack" aria-labelledby="import-make-h" data-testid="import-make">
        <h2 id="import-make-h">Make the sampling plan</h2>
        {updating && <p className="muted small">Only the values you accept are changed, and only in the points you matched above. A value the plan already has is replaced only if you accept the file's value for it, one by one.</p>}
        {plans.length > 0 && target === "" && <p className="muted small">Choose what this upload does (at the top of this page) before you make or update a plan.</p>}
        {target === "new" && (
          <div className="stack">
            <label className="field">
              <span>Title of the new plan</span>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} data-testid="import-title" />
            </label>
            {titleField.value && (
              <div className="row wrap">
                <span className="small">
                  The file's title: <strong>{titleField.value}</strong> <span className="tag">{CONFIDENCE_LABEL[titleField.confidence]}</span>
                </span>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setTitle(titleField.value);
                    set(titleField.id, titleField.value);
                  }}
                  data-testid="import-use-title"
                >
                  Use this title
                </button>
                {titleDecided && <span className="small">Used.</span>}
              </div>
            )}
          </div>
        )}
        {SERVER_MODE && !session.aiExample && (
          <label className="check">
            <input type="checkbox" checked={keepCopy} onChange={(e) => setKeepCopy(e.target.checked)} data-testid="import-keep-copy" />
            <span>Keep a copy in My files</span>
          </label>
        )}
        {!SERVER_MODE && <p className="muted small">The file was read in your browser and has not been sent anywhere.</p>}
        {error && (
          <p className="error" role="alert" data-testid="import-error">
            {error}
          </p>
        )}
        <div className="row wrap">
          <button type="button" className="btn primary" onClick={submit} data-testid="import-create">
            {updating ? `Update ${updating.id}` : "Make the sampling plan"}
          </button>
          <button type="button" className="btn ghost" onClick={closeUpload}>
            Cancel
          </button>
          <SamplingFormButton testId="import-blank-form" className="btn ghost" />
        </div>
      </section>
    </div>
  );
}

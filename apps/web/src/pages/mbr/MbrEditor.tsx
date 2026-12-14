import { useTrdTemplateFor } from "../../trd-template-source";
import {
  addBlockForRequirement,
  addBlockFromLibrary,
  addCustomBlock,
  addPlanPointToSection,
  addSection,
  blocksForUnitOp,
  deleteMbr,
  holdEntryInfo,
  partTwoSteps,
  mbrHoldSuggestions,
  mbrOpenItems,
  mbrPpqOnlyItems,
  mbrStageView,
  mergeMbr,
  moveSection,
  numberSteps,
  renderStepText,
  removeBlock,
  removeSection,
  sampleHomeBlock,
  sampleNotices,
  setIncludeAnyway,
  splitIndex,
  splitMbr,
  trdNotices,
  trdRequirementsWithoutStep,
  updateMbr,
  updateSection,
  updateSplit,
  type MbrOpenItem,
  type TrdRequirement,
} from "@gap/engine";
import type { MbrRecord, MbrSection, SamplingPlan } from "@gap/process-model";
import { Fragment, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../HelpTip";
import { Modal } from "../../components";
import { countOf, dateTime } from "../../lib";
import { href, navigate } from "../../router";
import { useStore } from "../../store";
import { useMbrLibrary } from "../../mbr-blocks-store";
import { BlockCard, type BlockEnv } from "./MbrBlocks";
import { EmptySections } from "./MbrEmpty";
import { MbrFrame } from "./MbrFrame";
import { MbrExcipients } from "./MbrExcipients";
import { MbrOutput } from "./MbrOutput";
import type { Run } from "../sampling/SamplingFlow";

/** One batch record: details, sections with their blocks, what is still open, and the output. */
export function MbrEditor({ rec, tab = "edit" }: { rec: MbrRecord; tab?: "edit" | "word" }) {
  const project = useStore((s) => s.project)!;
  const update = useStore((s) => s.update);
  const library = useMbrLibrary();
  const [error, setError] = useState("");
  const [openBlocks, setOpenBlocks] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ kind: "record" } | { kind: "section"; section: MbrSection } | { kind: "block"; blockId: string; title: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const run: Run = (fn, status) => {
    const err = update(fn, status);
    setError(err ?? "");
    return !err;
  };
  const numbers = useMemo(() => numberSteps(rec), [rec]);
  const trdN = useMemo(() => trdNotices(project, rec), [project, rec]);
  const sampleN = useMemo(() => sampleNotices(project, rec), [project, rec]);
  const trd = project.trd.documents.find((d) => d.id === rec.trdId);
  const plan = project.sampling.plans.find((p) => p.id === rec.planId);
  // The batch record's line about its TRD's open items counts the TRD's headings still to complete, as the TRD itself does.
  const trdTemplate = useTrdTemplateFor();
  const open = useMemo(() => mbrOpenItems(project, rec, library, trdTemplate), [project, rec, library, trdTemplate]);
  const requirements = useMemo(() => trdRequirementsWithoutStep(rec, trd, library), [rec, trd, library]);
  const cut = splitIndex(rec);
  // Only a pointer: the author decides whether to split there. Nothing is split or preselected from this.
  const suggestions = useMemo(() => mbrHoldSuggestions(plan, rec), [plan, rec]);

  const toggle = (id: string) =>
    setOpenBlocks((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const goToRow = (blockId: string, rowId: string) => {
    setOpenBlocks((s) => new Set(s).add(blockId));
    // The block opens first; focus follows once the row exists.
    setTimeout(() => {
      const el = document.getElementById(`mbr-row-${rowId}`);
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    }, 50);
  };
  // From an open item about a plan point: opens the section's blocks and moves focus to the first sample picker there, where the author
  // chooses the block and the point. A section with no block has no picker; focus then goes to its heading.
  const goToSection = (sectionId: string) => {
    const section = rec.sections.find((s) => s.id === sectionId);
    if (!section) return;
    setOpenBlocks((s) => {
      const n = new Set(s);
      section.blocks.forEach((b) => n.add(b.id));
      return n;
    });
    setTimeout(() => {
      const picker = section.blocks.map((b) => document.getElementById(`mbr-sample-pick-${b.id}`)).find((el) => el !== null);
      const target = picker ?? document.getElementById(`mbr-sec-${section.id}`);
      target?.scrollIntoView({ block: "center" });
      target?.focus();
    }, 50);
  };
  // A plan point that names no unit operation could go into any section: the author is taken to the list of sections to choose.
  const goToSections = () => {
    const el = document.getElementById("mbr-sections-h");
    el?.scrollIntoView({ block: "start" });
    el?.focus();
  };

  return (
    <MbrFrame rec={rec} tab={tab}>
      {tab === "word" ? (
        <MbrOutput rec={rec} />
      ) : (
        <>
      {error && (
        <p className="notice" role="alert" data-testid="mbr-error">
          {error}
        </p>
      )}

      <StagePanel rec={rec} run={run} />

      <Details rec={rec} run={run} trdTitle={trd ? `${trd.id}: ${trd.title}` : undefined} planTitle={plan ? `${plan.id}: ${plan.title}` : undefined} />

      {rec.trdId && !trd && <p className="notice small">The technical requirements document this record started from ({rec.trdId}) is no longer in this project. The values keep their copy.</p>}
      {(trdN.length > 0 || sampleN.length > 0) && (
        <section className="card stack" aria-labelledby="mbr-changes-h" data-testid="mbr-changes">
          <h2 id="mbr-changes-h">Changed since this record was set</h2>
          <p className="small">
            {trdN.length > 0 && `${trdN.length} TRD ${trdN.length === 1 ? "value" : "values"} changed. `}
            {sampleN.length > 0 && `${sampleN.length} sample ${sampleN.length === 1 ? "row" : "rows"} changed in the sampling plan. `}
            Nothing is rewritten for you: open the ready-made step and press the Update button on the row you want to bring up to date.
          </p>
        </section>
      )}

      <OpenItems rec={rec} plan={plan} open={open} requirements={requirements} library={library} run={run} goToRow={goToRow} goToSection={goToSection} goToSections={goToSections} />

      <MbrExcipients rec={rec} />

      <section className="stack" aria-labelledby="mbr-sections-h" data-tour="mbr-sections">
        <div className="row wrap between">
          <h2 id="mbr-sections-h" tabIndex={-1}>
            Sections
          </h2>
          {/* With no sections there is nothing to open or close (EOU-27): the empty record shows one next step instead. */}
          {rec.sections.length > 0 && (
          <button
            type="button"
            className="btn small"
            data-testid="mbr-blocks-toggle-all"
            onClick={() => {
              const all = rec.sections.flatMap((s) => s.blocks.map((b) => b.id));
              setOpenBlocks((s) => (all.every((id) => s.has(id)) ? new Set() : new Set(all)));
            }}
          >
            Open or close all ready-made steps
          </button>
          )}
          {rec.sections.length > 0 && <HelpTip label="the ready-made steps" text="Each section holds ready-made steps, with their rows (values, samples, checks). They start closed to keep the page short; this opens every one at once so you can read them, or closes them again." />}
        </div>
        {rec.sections.length === 0 && <EmptySections rec={rec} trd={trd} plan={plan} run={run} />}
        {rec.sections.map((s, si) => (
          <Fragment key={s.id}>
          <SectionView
            rec={rec}
            section={s}
            index={si}
            count={rec.sections.length}
            part={cut < 0 ? undefined : si <= cut ? 1 : 2}
            env={{ rec, section: s, numbers, library, trdNotices: trdN, sampleNotices: sampleN, run }}
            openBlocks={openBlocks}
            toggle={toggle}
            run={run}
            library={library}
            askRemoveSection={(el) => {
              opener.current = el;
              setConfirm({ kind: "section", section: s });
            }}
            askRemoveBlock={(el, blockId, title) => {
              opener.current = el;
              setConfirm({ kind: "block", blockId, title });
            }}
          />
          {si < rec.sections.length - 1 && <SplitGap rec={rec} section={s} plan={plan} suggestions={suggestions.filter((x) => x.afterSectionId === s.id)} run={run} />}
          </Fragment>
        ))}
        <AddSection rec={rec} run={run} />
      </section>

      <section className="card stack no-print" aria-labelledby="mbr-delete-h">
        <h2 id="mbr-delete-h">Delete this batch record</h2>
        <p className="muted small">The record leaves the project. The change log keeps what it said.</p>
        <div>
          <button
            type="button"
            className="btn danger"
            data-testid="mbr-delete"
            onClick={(e) => {
              opener.current = e.currentTarget;
              setConfirm({ kind: "record" });
            }}
          >
            Delete batch record
          </button>
        </div>
      </section>
        </>
      )}

      {confirm && (
        <Modal
          open
          onOpenChange={(o) => !o && setConfirm(null)}
          title={confirm.kind === "record" ? "Delete this batch record?" : confirm.kind === "section" ? "Remove this section?" : "Remove this ready-made step?"}
          description={confirm.kind === "record" ? `${rec.id}: ${rec.title}` : confirm.kind === "section" ? `${confirm.section.title}, with ${countOf(confirm.section.blocks.length, "ready-made step")}.` : confirm.title}
          restoreFocus={() => opener.current}
        >
          <div className="row end">
            <button type="button" className="btn" autoFocus onClick={() => setConfirm(null)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn danger"
              data-testid="mbr-confirm-remove"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c.kind === "record") {
                  if (run((p, a) => deleteMbr(p, rec.id, a), "Batch record deleted")) navigate("/mbr");
                } else if (c.kind === "section") run((p, a) => removeSection(p, rec.id, c.section.id, a), "Section removed");
                else run((p, a) => removeBlock(p, rec.id, c.blockId, a), "Ready-made step removed");
              }}
            >
              Remove
            </button>
          </div>
        </Modal>
      )}
    </MbrFrame>
  );
}

function Details({ rec, run, trdTitle, planTitle }: { rec: MbrRecord; run: Run; trdTitle: string | undefined; planTitle: string | undefined }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(rec.title);
  const [docRef, setDocRef] = useState(rec.docRef ?? "");
  const [version, setVersion] = useState(rec.version ?? "");
  const [purpose, setPurpose] = useState(rec.purpose ?? "");
  const editBtn = useRef<HTMLButtonElement>(null);
  const done = () => {
    setEditing(false);
    setTimeout(() => editBtn.current?.focus(), 0);
  };
  return (
    <section className="card stack" aria-labelledby="mbr-details-h">
      <h2 id="mbr-details-h">Document details</h2>
      {!editing ? (
        <div className="batch-summary" role="group" aria-label="Document details summary" data-testid="mbr-details-summary">
          <dl>
            <div>
              <dt>Title:</dt>
              <dd>
                <strong>{rec.title}</strong>
              </dd>
            </div>
            <div>
              <dt>Document reference:</dt>
              <dd>{rec.docRef?.trim() || "not given"}</dd>
            </div>
            <div>
              <dt>Version:</dt>
              <dd>{rec.version?.trim() || "not given"}</dd>
            </div>
            <div>
              <dt>Purpose:</dt>
              <dd>{rec.purpose?.trim() || "not written yet"}</dd>
            </div>
            <div>
              <dt>TRD record:</dt>
              <dd>{trdTitle && rec.trdId ? <a href={href("/trd", { trd: rec.trdId })}>{trdTitle}</a> : "none"}</dd>
            </div>
            <div>
              <dt>Sampling plan:</dt>
              <dd>{planTitle && rec.planId ? <a href={href("/sampling", { plan: rec.planId })}>{planTitle}</a> : "none"}</dd>
            </div>
            <div>
              <dt>Last changed:</dt>
              <dd>{dateTime(rec.updatedAt)}</dd>
            </div>
          </dl>
          <div className="batch-actions">
            <button
              ref={editBtn}
              type="button"
              className="btn"
              aria-label="Edit document details"
              data-testid="mbr-details-edit"
              onClick={() => {
                setTitle(rec.title);
                setDocRef(rec.docRef ?? "");
                setVersion(rec.version ?? "");
                setPurpose(rec.purpose ?? "");
                setEditing(true);
              }}
            >
              Edit
            </button>
          </div>
        </div>
      ) : (
        <>
          <label className="field">
            <span>Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} data-testid="mbr-title" />
          </label>
          <div className="row wrap">
            <label className="field">
              <span>Document reference (optional)</span>
              <input value={docRef} onChange={(e) => setDocRef(e.target.value)} data-testid="mbr-docref" />
            </label>
            <label className="field">
              <span>Version (optional)</span>
              <input value={version} onChange={(e) => setVersion(e.target.value)} data-testid="mbr-version" />
            </label>
          </div>
          <label className="field">
            <span>Purpose (optional)</span>
            <textarea rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} data-testid="mbr-purpose" />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              data-testid="mbr-details-save"
              onClick={() => {
                if (run((p, a) => updateMbr(p, rec.id, { title, docRef, version, purpose }, a), "Details saved")) done();
              }}
            >
              Save details
            </button>
            <button type="button" className="btn" onClick={done}>
              Cancel
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * PPQ-only items of the record (hold and time challenges, PPQ samples). At a stage other than PPQ the Word document leaves them out;
 * here they all stay visible and each can be switched back on with "Include anyway". Nothing is deleted by the stage.
 */
function StagePanel({ rec, run }: { rec: MbrRecord; run: Run }) {
  const project = useStore((s) => s.project)!;
  const view = useMemo(() => mbrStageView(project, rec), [project, rec]);
  const items = useMemo(() => mbrPpqOnlyItems(project, rec), [project, rec]);
  if (!view.stage || items.length === 0) return null;
  const leftIds = new Set(view.leftOut.map((i) => i.id));
  const kindWord = { step: "Step", parameter: "Parameter", sample: "Sample" } as const;
  return (
    <section className="card stack" aria-labelledby="mbr-stage-h" data-testid="mbr-stage-panel">
      <h2 id="mbr-stage-h">PPQ-only items</h2>
      {view.sentence ? <p data-testid="mbr-left-out-sentence">{view.sentence}</p> : <p>All PPQ-only items are included in the document.</p>}
      <p className="muted small">They stay in this record. Press Include anyway to put one into the Word document.</p>
      <ul className="plain-list stack">
        {items.map((i) => {
          const left = leftIds.has(i.id);
          return (
            <li key={i.id} className="row wrap">
              <span>
                <strong>{kindWord[i.kind]} {i.id}</strong>: {i.text} ({i.where}) <em>{left ? "Left out of the document" : view.stage !== "ppq" ? "Included anyway" : "Included"}</em>
              </span>
              {view.stage !== "ppq" && (
                <button type="button" className="btn small" aria-label={`${left ? "Include anyway" : "Leave out again"}: ${i.id}`} onClick={() => run((p, a) => setIncludeAnyway(p, rec.id, [i.id], left, a), left ? "Included anyway" : "Left out again")}>
                  {left ? "Include anyway" : "Leave out again"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function OpenItems({
  rec,
  plan,
  open,
  requirements,
  library,
  run,
  goToRow,
  goToSection,
  goToSections,
}: {
  rec: MbrRecord;
  plan: SamplingPlan | undefined;
  open: ReturnType<typeof mbrOpenItems>;
  requirements: TrdRequirement[];
  library: ReturnType<typeof useMbrLibrary>;
  run: Run;
  goToRow: (blockId: string, rowId: string) => void;
  goToSection: (sectionId: string) => void;
  goToSections: () => void;
}) {
  const rest = open.filter((o) => o.kind !== "no_step");
  return (
    <section className="card stack" aria-labelledby="mbr-open-h" data-testid="mbr-open-items">
      <h2 id="mbr-open-h">Open items ({open.length})</h2>
      <p className="muted small">For information. Nothing here blocks you; it is what the record still leaves open.</p>
      {open.length === 0 && <p>Nothing open.</p>}
      {rest.length > 0 && (
        <ul className="plain-list">
          {rest.map((o, i) => (
            <li key={i} className="row wrap">
              <span>
                <strong>{o.text}</strong>: {o.where}
              </span>
              {o.blockId && o.rowId && (
                <button type="button" className="btn small" aria-label={`Go to row: ${o.where}`} onClick={() => goToRow(o.blockId!, o.rowId!)}>
                  Go to row
                </button>
              )}
              {o.kind === "sample_not_in_record" && <PlanPointActions rec={rec} plan={plan} item={o} library={library} run={run} goToSection={goToSection} goToSections={goToSections} />}
            </li>
          ))}
        </ul>
      )}
      {requirements.length > 0 && (
        <div className="stack" data-testid="mbr-requirements">
          <h3>TRD requirement without a batch record step ({requirements.length})</h3>
          <ul className="plain-list">
            {requirements.map((q) => {
              const lib = q.suggestedBlockIds.map((id) => library.find((b) => b.id === id)).filter((b) => b !== undefined);
              return (
                <li key={`${q.unitOp}.${q.collection}.${q.itemKey}`} className="row wrap" data-testid={`mbr-req-${q.unitOp}-${q.itemKey}`}>
                  <span>
                    {q.stepLabel}: {q.label}
                  </span>
                  {lib.map((b) => (
                    <button key={b.id} type="button" className="btn small" aria-label={`Add ready-made step: ${b.title} for ${q.label}`} data-testid={`mbr-req-add-${q.itemKey}`} onClick={() => run((p, a) => addBlockForRequirement(p, rec.id, q, b, a).project, "Ready-made step added")}>
                      Add ready-made step: {b.title}
                    </button>
                  ))}
                  <button type="button" className="btn small" aria-label={`Add a step of my own for ${q.label}`} onClick={() => run((p, a) => addBlockForRequirement(p, rec.id, q, undefined, a).project, "Ready-made step added")}>
                    Add a step of my own
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * What the author can do about a plan point the record leaves out. Exactly one section fits and it has a block that holds sample rows: the
 * point is added there in one click (the row, and its sampling step where a block names a place for it). Otherwise the author chooses: the
 * section's own sample picker (several sections fit, or the section has no block that holds sample rows), or the list of sections when the
 * plan names no unit operation for the point. Nothing is added until a button is pressed.
 */
function PlanPointActions({
  rec,
  plan,
  item,
  library,
  run,
  goToSection,
  goToSections,
}: {
  rec: MbrRecord;
  plan: SamplingPlan | undefined;
  item: MbrOpenItem;
  library: ReturnType<typeof useMbrLibrary>;
  run: Run;
  goToSection: (sectionId: string) => void;
  goToSections: () => void;
}) {
  const pointId = item.pointId;
  const point = plan?.points.find((p) => p.id === pointId);
  const sections = rec.sections.filter((s) => item.sectionIds?.includes(s.id));
  if (!pointId || !point || sections.length === 0) return null;
  const only = sections.length === 1 ? sections[0]! : undefined;
  if (only && sampleHomeBlock(only, point, library)) {
    return (
      <button
        type="button"
        className="btn small"
        aria-label={`Add to ${only.title}: sample ${pointId}`}
        data-testid={`mbr-plan-point-add-${pointId}`}
        onClick={() => run((p, a) => addPlanPointToSection(p, rec.id, only.id, pointId, library, a), `Sample row ${pointId} added to ${only.title}`)}
      >
        Add to {only.title}
      </button>
    );
  }
  if (item.chooseWhere && !only) {
    return (
      <button type="button" className="btn small" aria-label={`Go to the sections: choose where sample ${pointId} goes`} data-testid={`mbr-plan-point-sections-${pointId}`} onClick={goToSections}>
        Go to the sections
      </button>
    );
  }
  return (
    <>
      {sections.map((s) => (
        <button key={s.id} type="button" className="btn small" aria-label={`Go to ${s.title}: choose the block for sample ${pointId}`} data-testid={`mbr-plan-point-go-${pointId}-${s.id}`} onClick={() => goToSection(s.id)}>
          Go to {s.title}
        </button>
      ))}
    </>
  );
}

function SectionView({
  rec,
  section,
  index,
  count,
  part,
  env,
  openBlocks,
  toggle,
  run,
  library,
  askRemoveSection,
  askRemoveBlock,
}: {
  rec: MbrRecord;
  section: MbrSection;
  index: number;
  count: number;
  /** Which part of a split record the section is in. Absent for a record that is not split. */
  part: 1 | 2 | undefined;
  env: BlockEnv;
  openBlocks: Set<string>;
  toggle: (id: string) => void;
  run: Run;
  library: ReturnType<typeof useMbrLibrary>;
  askRemoveSection: (el: HTMLElement) => void;
  askRemoveBlock: (el: HTMLElement, blockId: string, title: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(section.title);
  const [pick, setPick] = useState("");
  const [custom, setCustom] = useState("");
  const renameBtn = useRef<HTMLButtonElement>(null);
  const offered = section.unitOp ? blocksForUnitOp(library, section.unitOp) : library;
  return (
    <section className="card stack" aria-labelledby={`mbr-sec-${section.id}`} data-testid={`mbr-section-${section.id}`}>
      <div className="row wrap between">
        {!renaming ? (
          <h3 id={`mbr-sec-${section.id}`} tabIndex={-1}>
            {index + 1}. {section.title}
            {part && (
              <span className="guide-badge split-part" data-testid={`mbr-part-label-${section.id}`}>
                Part {part}
              </span>
            )}
          </h3>
        ) : (
          <label className="field grow">
            <span>Section title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} data-testid={`mbr-section-title-${section.id}`} />
          </label>
        )}
        <span className="row wrap">
          {!renaming ? (
            <button ref={renameBtn} type="button" className="btn small" aria-label={`Rename section ${section.title}`} onClick={() => { setTitle(section.title); setRenaming(true); }}>
              Rename
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn primary small"
                onClick={() => {
                  if (run((p, a) => updateSection(p, rec.id, section.id, { title }, a), "Section renamed")) {
                    setRenaming(false);
                    setTimeout(() => renameBtn.current?.focus(), 0);
                  }
                }}
              >
                Save title
              </button>
              <button type="button" className="btn small" onClick={() => setRenaming(false)}>
                Cancel
              </button>
            </>
          )}
          <button type="button" className="btn small" aria-label={`Move section ${section.title} up`} disabled={index === 0} onClick={() => run((p, a) => moveSection(p, rec.id, section.id, -1, a), "Section moved")}>
            Up
          </button>
          <button type="button" className="btn small" aria-label={`Move section ${section.title} down`} disabled={index === count - 1} onClick={() => run((p, a) => moveSection(p, rec.id, section.id, 1, a), "Section moved")}>
            Down
          </button>
          <button type="button" className="btn small" aria-label={`Remove section ${section.title}`} data-testid={`mbr-section-remove-${section.id}`} onClick={(e) => askRemoveSection(e.currentTarget)}>
            Remove
          </button>
        </span>
      </div>
      {section.blocks.length === 0 && <p className="muted small">No ready-made steps in this section yet.</p>}
      {section.blocks.map((b, bi) => (
        <BlockCard key={b.id} env={env} block={b} index={bi} count={section.blocks.length} open={openBlocks.has(b.id)} onToggle={() => toggle(b.id)} onRemove={(el) => askRemoveBlock(el, b.id, b.title)} />
      ))}
      <div className="row wrap end-align">
        <label className="field">
          <span>Add a ready-made step from the library</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} data-testid={`mbr-add-lib-${section.id}`}>
            <option value="">Choose a ready-made step</option>
            {offered.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn small"
          disabled={!pick}
          data-testid={`mbr-add-lib-btn-${section.id}`}
          onClick={() => {
            const lib = library.find((b) => b.id === pick);
            if (lib && run((p, a) => addBlockFromLibrary(p, rec.id, section.id, lib, a).project, "Ready-made step added")) setPick("");
          }}
        >
          Add ready-made step
        </button>
        <label className="field grow">
          <span>Or a step of my own</span>
          <input value={custom} onChange={(e) => setCustom(e.target.value)} data-testid={`mbr-add-custom-${section.id}`} />
        </label>
        <button
          type="button"
          className="btn small"
          disabled={!custom.trim()}
          data-testid={`mbr-add-custom-btn-${section.id}`}
          onClick={() => {
            if (run((p, a) => addCustomBlock(p, rec.id, section.id, { title: custom }, a).project, "Ready-made step added")) setCustom("");
          }}
        >
          Add my own step
        </button>
      </div>
    </section>
  );
}

function AddSection({ rec, run }: { rec: MbrRecord; run: Run }) {
  const [title, setTitle] = useState("");
  return (
    <div className="row wrap end-align card">
      <label className="field grow">
        <span>New section</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} data-testid="mbr-section-new" />
      </label>
      <button
        type="button"
        className="btn"
        disabled={!title.trim()}
        data-testid="mbr-section-add"
        onClick={() => {
          if (run((p, a) => addSection(p, rec.id, { title }, a).project, "Section added")) setTitle("");
        }}
      >
        Add section
      </button>
    </div>
  );
}

/**
 * The gap after a section. An unsplit record offers "Split here" (and, when the sampling plan has a hold at this gap, says so: the hint is
 * only a pointer, the author chooses). The gap where the record is split shows the two hold entries and the settings of the split.
 */
function SplitGap({ rec, section, plan, suggestions, run }: { rec: MbrRecord; section: MbrSection; plan: SamplingPlan | undefined; suggestions: ReturnType<typeof mbrHoldSuggestions>; run: Run }) {
  const project = useStore((s) => s.project)!;
  const split = rec.split;
  if (split) return split.afterSectionId === section.id ? <SplitPanel rec={rec} plan={plan} run={run} info={holdEntryInfo(project, rec)} /> : null;
  return (
    <div className="split-gap no-print" data-testid={`mbr-gap-${section.id}`}>
      {suggestions.map((x) => (
        <p key={x.hold.id} className="notice small" data-testid={`mbr-split-hint-${section.id}`}>
          The sampling plan has a hold here: {x.hold.label}
        </p>
      ))}
      <div className="row wrap">
        <button
          type="button"
          className="btn small"
          data-testid={`mbr-split-${section.id}`}
          aria-label={`Split here, after section ${section.title}`}
          onClick={() => run((p, a) => splitMbr(p, rec.id, { afterSectionId: section.id }, a), "Record split into two parts")}
        >
          Split here
        </button>
        {suggestions.map((x) => (
          <button
            key={x.hold.id}
            type="button"
            className="btn small"
            data-testid={`mbr-split-with-${x.hold.id}`}
            onClick={() => run((p, a) => splitMbr(p, rec.id, { afterSectionId: section.id, planHoldId: x.hold.id }, a), "Record split into two parts")}
          >
            Split here and use the hold {x.hold.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SplitPanel({ rec, plan, run, info }: { rec: MbrRecord; plan: SamplingPlan | undefined; run: Run; info: ReturnType<typeof holdEntryInfo> }) {
  const split = rec.split!;
  const numbers = useMemo(() => numberSteps(rec), [rec]);
  const [ref1, setRef1] = useState(split.part1DocRef ?? "");
  const [ref2, setRef2] = useState(split.part2DocRef ?? "");
  const limits = rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.timeLimits));
  const patch = (p: Parameters<typeof updateSplit>[2], status: string) => run((pr, a) => updateSplit(pr, rec.id, p, a), status);
  return (
    <section className="card stack split-panel" aria-labelledby="mbr-split-h" data-testid="mbr-split-panel">
      <div className="row wrap between">
        <h3 id="mbr-split-h">Split of the record: Part 1 ends here, Part 2 starts after the hold</h3>
        <button type="button" className="btn small" data-testid="mbr-merge" onClick={() => run((p, a) => mergeMbr(p, rec.id, a), "Parts merged back into one record")}>
          Merge back into one record
        </button>
      </div>
      <p className="small muted">
        Both parts are one record: they share the TRD links, notices and time limits, and the section and step numbers run on from Part 1 into Part 2. Each part has its own document number and its own Word export. The choices in the lists below are saved as soon as you make them; the document numbers are saved with their button.
      </p>
      <div className="row wrap end-align">
        <label className="field grow">
          <span>Part 1 document number</span>
          <input value={ref1} onChange={(e) => setRef1(e.target.value)} data-testid="mbr-split-ref1" />
        </label>
        <label className="field grow">
          <span>Part 2 document number</span>
          <input value={ref2} onChange={(e) => setRef2(e.target.value)} data-testid="mbr-split-ref2" />
        </label>
        <button type="button" className="btn small" data-testid="mbr-split-refs-save" onClick={() => patch({ part1DocRef: ref1, part2DocRef: ref2 }, "Document numbers saved")}>
          Save document numbers
        </button>
      </div>
      <div className="row wrap end-align">
        <label className="field grow">
          <span>Hold the sampling plan describes at this break</span>
          <select value={split.planHoldId ?? ""} onChange={(e) => patch({ planHoldId: e.target.value || null }, "Hold changed")} data-testid="mbr-split-hold">
            <option value="">Not chosen yet</option>
            {(plan?.holds ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow">
          <span>Hold time limit the elapsed time is compared with</span>
          <select value={split.holdLimitId ?? ""} onChange={(e) => patch({ holdLimitId: e.target.value || null }, "Hold time limit changed")} data-testid="mbr-split-limit">
            <option value="">Not chosen yet</option>
            {limits.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {t.value ? `: ${t.value}${t.unit ? ` ${t.unit}` : ""}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row wrap end-align">
        <label className="field grow">
          <span>The hold ends at step</span>
          <span className="small muted" id="mbr-hold-end-help">Pick the step in which the bag or tank is emptied, the step where the hold stops.</span>
          <select aria-describedby="mbr-hold-end-help" value={split.holdEndStepId ?? ""} onChange={(e) => patch({ holdEndStepId: e.target.value || null }, "Hold end step changed")} data-testid="mbr-split-hold-end-step">
            <option value="">Not chosen yet</option>
            {partTwoSteps(rec).map((x) => (
              <option key={x.step.id} value={x.step.id} title={renderStepText(x.step.text, numbers)}>
                {numbers.get(x.step.id)} ({x.section.title}): {renderStepText(x.step.text, numbers).slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="small muted">
        {info.holdEndStepId
          ? "The hold-end entry sits right after this step, in the batch record, the Process view and the Word and HTML files."
          : "Not chosen yet: the hold-end entry stays at the top of Part 2 and the open items ask. Choose the step once the hold is over."}
      </p>
      {info.holdMissing && <p className="notice small">The hold named earlier is no longer in the sampling plan. Choose another or none.</p>}
      <div className="table-scroll" role="region" aria-label="Hold entries where the parts meet" tabIndex={0}>
        <table data-testid="mbr-split-entries">
          <caption>Hold entries where the parts meet</caption>
          <thead>
            <tr>
              <th scope="col">Entry</th>
              <th scope="col">Part</th>
              <th scope="col">Samples from the sampling plan</th>
            </tr>
          </thead>
          <tbody>
            {info.entries.map((e) => (
              <tr key={e.edge} data-testid={`mbr-split-entry-${e.edge}`}>
                <th scope="row">{e.edge === "start" ? "Hold start (end of Part 1)" : info.holdEndStepId ? `Hold end (after step ${numbers.get(info.holdEndStepId)})` : "Hold end (start of Part 2)"}</th>
                <td>Part {e.part}</td>
                <td>{e.samples.length ? e.samples.map((x) => `${x.pointId} ${x.test}`).join(", ") : info.hold ? "none in the plan" : "no hold chosen"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        Each entry has write-in lines for date and time, done by, checked by, vessel or bag ID, storage temperature and room. The hold-end entry also has the elapsed hold time, written by the operator next to{" "}
        {info.limit ? `the limit "${info.limit.label}"` : 'the word "TBD"'}.
      </p>
    </section>
  );
}

import { content as shippedContent } from "@gap/content";
import { buildTrdData, buildTrdDocument, clearTrdTemplateChoice, projectLabel, setTrdTemplateChoice, stampDocument, TRD_FOLLOWS_HEADINGS, TRD_OPTIONAL_SECTIONS, TRD_TO_COMPLETE_TEXT, trdAllUnitIds, trdBasisText, trdHeadingsToComplete, trdOpenCount, type TrdOptionalSection, trdTemplateChoiceText, trdTemplateDocument, trdUnitModel, updateTrd } from "@gap/engine";
import { TRD_FORMAT_VERSION, type TrdApproval, type TrdDocument } from "@gap/process-model";
import { renderHtmlPreview } from "@gap/renderers";
import { useEffect, useMemo, useState } from "react";
import { followedTemplate, useTrdTemplateFor } from "../../trd-template-source";
import { useTemplates } from "../../templates-store";
import { href } from "../../router";
import { APP_VERSION, documentFileStem } from "../../lib";
import { useRoute } from "../../router";
import { useContent, useStore } from "../../store";
import { useVersionStamp } from "../../version-ui";
import { BUILTIN_RECORD, ExportHistory, exportsOfDocument, GENERIC_MODES, trdMatchState, useWordChoice, WordPanel } from "../shared/document-panels";
import { DocumentOutput, DocumentPreviewSection, ExportButton, PreviewToggle, useDownloadFlow, useExportRecorder } from "../shared/document-output";
import { ReasonDialog } from "../shared/ReasonDialog";
import type { Run } from "../sampling/SamplingFlow";
import { TrdFormButton } from "./TrdUploadButton";

/**
 * Step 4 of a TRD: the Word or HTML draft, with a preview. The same rules as the other documents: the banner is in every output, a
 * download with open items is allowed only after the person has seen the count, and each download is written to the export
 * history with the versions behind it. The overrides list and the open items are never optional, so an export cannot hide them.
 */
export function TrdOutput({ d, run }: { d: TrdDocument; run: Run }) {
  const project = useStore((s) => s.project)!;
  const content = useContent();
  const update = useStore((s) => s.update);
  // Fixed when the page opens so the preview and every download of this visit carry the same time.
  const [generatedAt] = useState(() => new Date().toISOString());
  const [showPreview, setShowPreview] = useState(false);
  const [omit, setOmit] = useState<TrdOptionalSection[]>([]);
  const [omitEvidence, setOmitEvidence] = useState<TrdOptionalSection[]>([]);

  // The standard document starts on the Word template stored on the TRD (chosen when it was started) and keeps it up to date; the evidence record keeps its own, unsaved choice.
  const choice = useWordChoice(d.templateChoice, (pick) => {
    const err = update((p, actor) => setTrdTemplateChoice(p, d.id, pick, actor), "Word template of the TRD saved");
    if (err) flow.setDone(err);
  });
  const [removing, setRemoving] = useState(false);
  const evidenceChoice = useWordChoice();
  // Two documents from the same record: the short standard TRD for approval, and the evidence record for audit and inspection.
  const versionStamp = useVersionStamp();
  // The template this TRD follows (nothing when it follows none, or the library is still loading): its empty headings are open items in every number below.
  const trdTemplate = useTrdTemplateFor();
  const templateSource = useMemo(() => trdTemplate(d), [trdTemplate, d]);
  const templates = useTemplates((s) => s.items);
  const templatesReady = useTemplates((s) => s.ready);
  const followed = useMemo(() => followedTemplate(d, templates, templatesReady), [d, templates, templatesReady]);
  const doc = useMemo(() => stampDocument(buildTrdDocument(project, d, { generatedAt, appVersion: APP_VERSION, catalogVersion: content.versions.catalog, omit, content, ...(templateSource ? { template: templateSource } : {}) }), versionStamp), [project, d, content, generatedAt, omit, templateSource, versionStamp]);
  const evidenceDoc = useMemo(() => stampDocument(buildTrdDocument(project, d, { generatedAt, appVersion: APP_VERSION, catalogVersion: content.versions.catalog, omit: omitEvidence, content, variant: "evidence", ...(templateSource ? { template: templateSource } : {}) }), versionStamp), [project, d, content, generatedAt, omitEvidence, templateSource, versionStamp]);
  // For "A template's headings": the same document regrouped into pieces that can each go under a heading of the person's own template.
  const trdWord = useMemo(() => ({ d, unitDoc: trdUnitModel(doc, d) }), [d, doc]);
  // A TRD that follows a template's headings is shown and downloaded as HTML in that order too (trdTemplateDocument), so the preview says what the Word file does.
  // Word keeps its own render (it also carries the template's own text); both walk the same plan.
  const shown = useMemo(() => (templateSource ? trdTemplateDocument(doc, d, templateSource) : doc), [doc, d, templateSource]);
  const body = useMemo(() => (showPreview ? renderHtmlPreview(shown) : ""), [shown, showPreview]);
  const matchState = useMemo(() => (followed ? trdMatchState(followed, trdWord) : undefined), [followed, trdWord]);
  // The open-item number counts every section of the TRD, whatever is unticked for one download (the TRD itself is not changed by a download choice).
  // So a heading whose only content is a section that is unticked says "[To be completed.]" in this download but is not counted. That is said once, under the choice.
  const emptiedByOmit = useMemo(() => {
    if (!followed || !matchState || omit.length === 0) return [];
    const counted = new Set(trdHeadingsToComplete({ headings: followed.analysis.outline, mapping: followed.trdMapping, unitIds: trdAllUnitIds(project, d, content), headingTexts: d.headingTexts, addedBack: d.addedBack, ...(d.unplacedChoices?.[followed.id] ? { unplaced: d.unplacedChoices[followed.id]! } : {}) }).map((h) => h.headingIndex));
    return matchState.toComplete.filter((h) => !counted.has(h.headingIndex));
  }, [followed, matchState, omit, project, d, content]);
  const stem = documentFileStem(project.meta, "trd", d.id);
  const evidenceStem = documentFileStem(project.meta, "trd-evidence", d.id);
  const tbd = doc.tbdCount ?? 0;
  // One question for both documents of the TRD: the open-item count is the standard document's, as it always was.
  const flow = useDownloadFlow(tbd, {
    description: `This TRD still lists ${tbd} open ${tbd === 1 ? "item" : "items"}. They are listed in the document as open, not as decided.`,
    testId: "trd-tbd-warning",
    goTestId: "trd-download-anyway",
  });
  // The document lists the entries of its Open items section (tbd). The other TRD pages count those plus the blank fields in the process descriptions:
  // the line under the buttons gives both numbers in words so the two never look like a disagreement (EOU3-7).
  const openAll = useMemo(() => trdOpenCount(project, d, shippedContent, templateSource), [project, d, templateSource]);

  // "See it in the document" (Interview card): open the preview and scroll to the section.
  const route = useRoute();
  const section = route.params.get("section");
  useEffect(() => {
    if (!section) return;
    setShowPreview(true);
    const t = window.setTimeout(() => {
      const el = document.getElementById(`doc-${section}`);
      if (!el) return;
      el.scrollIntoView({ block: "start" });
      el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [section, d.id]);

  const record = useExportRecorder(doc, { documentId: d.id, versions: { catalog: content.versions.catalog, format: TRD_FORMAT_VERSION } });

  const exports = exportsOfDocument(project.document.exports, (f) => f === "trd-docx" || f === "trd-html" || f === "trd-evidence-docx" || f === "trd-evidence-html", d.id, project.trd.documents.length === 1);
  const standardOptions = TRD_OPTIONAL_SECTIONS.filter((s) => s.id === "overview");
  const evidenceOptions = TRD_OPTIONAL_SECTIONS.filter((s) => s.id !== "overview");

  return (
    <>
      <ApprovalsCard d={d} run={run} />
      <DocumentOutput
        prefix="trd"
        title="Technical requirements document"
        openItems={tbd}
        done={flow.done}
        openExtra={openAll.total > tbd && ` ${openAll.total - tbd} blank ${openAll.total - tbd === 1 ? "field" : "fields"} in the process descriptions are counted apart: ${openAll.total} in all, the number on the other TRD pages.`}
        downloads={
          <>
            <ExportButton flow={flow} doc={shown} stem={stem} type="html" testId="trd-download-html" record={() => record("trd-html", BUILTIN_RECORD, shown)}>
              Download TRD (HTML)
            </ExportButton>
            <PreviewToggle open={showPreview} onToggle={() => setShowPreview((v) => !v)} testId="trd-preview-toggle" />
          </>
        }
      >
        <p>
          {trdBasisText(projectLabel(project.meta), d)} This is the short document for approval: document control, the numbered sections and process descriptions, one table of parameters for each process step (set point, NOR (normal operating range), PAR (proven acceptable range) and unit), the open items, the approval section and the documents referred to. Where each value came from is in the evidence record below. It states no filing category: the only wording is "Requires regulatory affairs assessment".
        </p>
        <fieldset className="fs stack" data-testid="trd-sections">
          <legend>Optional sections in this download</legend>
          <p className="muted small">The process sections, the parameter tables, the overrides, the open items and the references are always in the document.</p>
          {standardOptions.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={!omit.includes(s.id)} data-testid={`trd-section-${s.id}`} onChange={(e) => setOmit(e.target.checked ? omit.filter((x) => x !== s.id) : [...omit, s.id])} /> <span>{s.label}</span>
            </label>
          ))}
          {emptiedByOmit.length > 0 && (
            <p className="small" role="status" data-testid="trd-omit-empties">
              Left empty by the sections you unticked: {emptiedByOmit.map((h) => h.title).join("; ")}. {emptiedByOmit.length === 1 ? "It says" : "They say"} "{TRD_TO_COMPLETE_TEXT}" in this download, and {emptiedByOmit.length === 1 ? "is" : "are"} not counted as open {emptiedByOmit.length === 1 ? "item" : "items"}, because the TRD itself has content for {emptiedByOmit.length === 1 ? "it" : "them"}.
            </p>
          )}
        </fieldset>
      </DocumentOutput>

      <section className="card stack no-print" aria-labelledby="trd-template-h" data-testid="trd-template-choice">
        <h2 id="trd-template-h">Word template for this TRD</h2>
        <p data-testid="trd-template-choice-text">{trdTemplateChoiceText(d.templateChoice)}</p>
        <p className="muted small">
          {d.templateChoice?.kind === "later" || !d.templateChoice
            ? "Nothing is chosen yet. You can choose below at any time. The built-in layout is used for a download until you do."
            : "The download below starts on this choice. Change the kind of Word document below to change it."}
        </p>
        {d.templateChoice && (
          <div className="row">
            <button className="btn" data-testid="trd-template-remove" onClick={() => setRemoving(true)}>
              Remove this choice
            </button>
          </div>
        )}
        {removing && (
          <ReasonDialog
            title="Remove the Word template choice?"
            description="The TRD will show no Word template as chosen. Nothing else changes."
            confirmLabel="Remove the choice"
            keepLabel="Keep it"
            testId="trd-template-remove-dialog"
            onClose={() => setRemoving(false)}
            onConfirm={(reason) => {
              const err = update((p, actor) => clearTrdTemplateChoice(p, d.id, reason, actor), "Word template choice removed");
              if (!err) setRemoving(false);
              return err ?? null;
            }}
          />
        )}
      </section>

      <WordPanel
        openItems={tbd}
        choice={choice}
        doc={doc}
        content={content}
        project={project}
        generatedAt={generatedAt}
        fileBase={stem}
        guard={flow.guard}
        onExported={(template) => record("trd-docx", template)}
        trd={trdWord}
        tagData={(m) => m.buildDocumentTagData(doc, content, project)}
        testIdPrefix="trd"
        dataPart={() => ({ kind: "trd-data", json: buildTrdData(project, d, doc, "standard") })}
        buttonLabel="Download TRD (Word)"
        note={'With "A template\'s headings", the sections of the TRD go under the headings of your template, as you matched them on "Match your headings". Your template\'s cover, headers, footers, styles and page setup are kept. Sections with no heading in your template are left out unless you add them at the end, and the Word file says which. For a tagged template, {title}, {banner}, {status}, {generated}, {meta}, {sections} and the project tags ({program}, {modality}, {sourceSite}, {targetSite} and the like) are filled, and {@body} or a section tag such as {@section_par_nor} brings in the TRD in your template\'s styles. The sections of each process step have their own tags, for example {@section_step_TS_01}.'}
      />

      <section className="card stack no-print" aria-labelledby="trd-evidence" data-testid="trd-evidence-output">
        <h2 id="trd-evidence">Evidence record</h2>
        <p>
          A separate document for audit and inspection. It is not for approval. It holds what the short document leaves out: every value with its basis, sources, status and classification, the other recorded values, the check of the set points against the NOR and PAR, the values behind the process descriptions, the source register and the traceability.
        </p>
        <fieldset className="fs stack" data-testid="trd-evidence-sections">
          <legend>Optional sections in the evidence record</legend>
          {evidenceOptions.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={!omitEvidence.includes(s.id)} data-testid={`trd-evidence-section-${s.id}`} onChange={(e) => setOmitEvidence(e.target.checked ? omitEvidence.filter((x) => x !== s.id) : [...omitEvidence, s.id])} /> <span>{s.label}</span>
            </label>
          ))}
        </fieldset>
        <div className="row wrap">
          <ExportButton flow={flow} doc={evidenceDoc} stem={evidenceStem} type="html" testId="trd-evidence-download-html" record={() => record("trd-evidence-html", BUILTIN_RECORD, evidenceDoc)}>
            Download evidence record (HTML)
          </ExportButton>
        </div>
      </section>

      <section className="card stack" aria-labelledby="trd-form-h" data-testid="trd-form-card">
        <h2 id="trd-form-h">Fill-in form (Word)</h2>
        <p className="small">A Word form with the values this TRD holds so far. Anyone can fill in the rest offline and you upload it back with "Upload a TRD" on the TRD page. A cell left empty stays not established.</p>
        <div className="row wrap">
          <TrdFormButton d={d} testId="trd-form-so-far" />
        </div>
      </section>

      <WordPanel
        openItems={tbd}
        choice={evidenceChoice}
        doc={evidenceDoc}
        content={content}
        project={project}
        generatedAt={generatedAt}
        fileBase={evidenceStem}
        guard={flow.guard}
        onExported={(template) => record("trd-evidence-docx", template, evidenceDoc)}
        modes={GENERIC_MODES}
        tagData={(m) => m.buildDocumentTagData(evidenceDoc, content, project)}
        testIdPrefix="trd-evidence"
        dataPart={() => ({ kind: "trd-data", json: buildTrdData(project, d, evidenceDoc, "evidence") })}
        idPrefix="trd-evidence-word"
        title="Evidence record (Word)"
        buttonLabel="Download evidence record (Word)"
      />

      <ExportHistory exports={exports} idPrefix="trd-export-history" title="Export history" />

      {showPreview && (
        <DocumentPreviewSection html={body} testId="trd-preview" headingId="trd-preview-h">
          {followed && matchState && (
            <div className="stack no-print">
              <p className="small" data-testid="trd-preview-follows">
                {TRD_FOLLOWS_HEADINGS(followed.name)}
              </p>
              <p className="small" data-testid="trd-preview-not-in-template">
                Not in your template: {matchState.leftOut.length} {matchState.leftOut.length === 1 ? "section" : "sections"}.{" "}
                {matchState.leftOut.length > 0 && <a href={href(`/templates/${followed.id}/trd-match`, { trd: d.id })}>See which and place them</a>}
              </p>
            </div>
          )}
        </DocumentPreviewSection>
      )}

      {flow.dialog}
    </>
  );
}

/** The optional approval section: roles the team names. Nothing is signed here; the document says it is a draft. */
function ApprovalsCard({ d, run }: { d: TrdDocument; run: Run }) {
  const [rows, setRows] = useState<TrdApproval[]>(d.approvals ?? []);
  const dirty = JSON.stringify(rows.filter((r) => r.role.trim())) !== JSON.stringify(d.approvals ?? []);
  const set = (i: number, patch: Partial<TrdApproval>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <section className="card stack no-print" aria-labelledby="trd-appr" data-testid="trd-approvals">
      <h2 id="trd-appr">Approval section (optional)</h2>
      <p className="muted small">Name the roles that approve this document, if your quality system asks for it. Left empty, the document has no approval section. The document is a draft and is never shown as signed.</p>
      {rows.map((r, i) => (
        <div key={i} className="row wrap end-align">
          <label className="field">
            <span>Role {i + 1}</span>
            <input value={r.role} onChange={(e) => set(i, { role: e.target.value })} data-testid={`trd-appr-role-${i}`} />
          </label>
          <label className="field">
            <span>Name (optional)</span>
            <input value={r.name ?? ""} onChange={(e) => set(i, { name: e.target.value })} />
          </label>
          <button type="button" className="btn small" aria-label={`Remove role ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <div className="row wrap">
        <button type="button" className="btn small" data-testid="trd-appr-add" onClick={() => setRows([...rows, { role: "" }])}>
          Add a role
        </button>
        <button type="button" className="btn primary small" disabled={!dirty} data-testid="trd-appr-save" onClick={() => run((p, actor) => updateTrd(p, d.id, { approvals: rows }, actor), "Approval roles saved")}>
          Save approval roles
        </button>
      </div>
    </section>
  );
}

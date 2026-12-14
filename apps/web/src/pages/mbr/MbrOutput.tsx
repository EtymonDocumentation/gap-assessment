import { useTrdTemplateFor } from "../../trd-template-source";
import { buildMbrDocument, mbrBasisText, projectLabel, stampDocument } from "@gap/engine";
import { MBR_FORMAT_VERSION, type MbrRecord } from "@gap/process-model";
import { renderHtmlPreview } from "@gap/renderers";
import { useMemo, useState } from "react";
import { HelpTip } from "../../HelpTip";
import { APP_VERSION, documentFileStem } from "../../lib";
import { useContent, useStore } from "../../store";
import { useVersionStamp } from "../../version-ui";
import { BUILTIN_RECORD, ExportHistory, exportsOfDocument, GENERIC_MODES, useWordChoice, WordPanel } from "../shared/document-panels";
import { DocumentOutput, DocumentPreviewSection, ExportButton, PreviewToggle, useDownloadFlow, useExportRecorder } from "../shared/document-output";

/**
 * The Word or HTML draft of a master batch record, with a preview. The same rules as the other documents: the banner is in every
 * output, a download with open items is allowed only after the person has seen the count, and each download is written to the export
 * history with the versions behind it. The open items and the "To be completed by the CMO" placeholders are never optional.
 */
export function MbrOutput({ rec }: { rec: MbrRecord }) {
  const project = useStore((s) => s.project)!;
  const content = useContent();
  // Fixed when the page opens so the preview and every download of this visit carry the same time.
  const [generatedAt] = useState(() => new Date().toISOString());
  const [showPreview, setShowPreview] = useState(false);

  const choice = useWordChoice();
  // A split record can be exported whole or one part at a time (each part has its own document number). "whole" is the default so an
  // unsplit record, and a split one nobody chose a part for, come out exactly as before.
  const [partChoice, setPartChoice] = useState<"whole" | "1" | "2">("whole");
  const part = rec.split && partChoice !== "whole" ? (Number(partChoice) as 1 | 2) : undefined;
  const versionStamp = useVersionStamp();
  const trdTemplate = useTrdTemplateFor();
  const doc = useMemo(() => stampDocument(buildMbrDocument(project, rec, { generatedAt, appVersion: APP_VERSION, catalogVersion: content.versions.catalog, part, trdTemplate }), versionStamp), [project, rec, content, generatedAt, part, versionStamp, trdTemplate]);
  const body = useMemo(() => (showPreview ? renderHtmlPreview(doc) : ""), [doc, showPreview]);
  const stem = documentFileStem(project.meta, "mbr", rec.id, { extra: part ? [`part${part}`] : [] });
  const tbd = doc.tbdCount ?? 0;

  const flow = useDownloadFlow(tbd, {
    description: `This batch record still lists ${tbd} open ${tbd === 1 ? "item" : "items"}. They are listed in the document as open, not as decided.`,
    testId: "mbr-tbd-warning",
    goTestId: "mbr-download-anyway",
  });
  const record = useExportRecorder(doc, { documentId: part ? `${rec.id}:part-${part}` : rec.id, versions: { catalog: content.versions.catalog, format: MBR_FORMAT_VERSION } });
  // The history of a record lists its whole-record and part downloads together; the id of a part is "MBR-001:part-1".
  const exports = exportsOfDocument(project.document.exports, (f) => f === "mbr-docx" || f === "mbr-html", rec.id, project.mbr.records.length === 1);

  return (
    <>
      <DocumentOutput
        prefix="mbr"
        title="Batch record (draft)"
        openItems={tbd}
        done={flow.done}
        downloads={
          <>
            <ExportButton flow={flow} doc={doc} stem={stem} type="html" testId="mbr-download-html" record={() => record("mbr-html", BUILTIN_RECORD)}>
              Download batch record (HTML)
            </ExportButton>
            <HelpTip label="the HTML export" text="Saves the draft as a web page you can open in any browser or print. Use it for a quick read; use the Word panel below for a document your reviewers can mark up." />
            <PreviewToggle open={showPreview} onToggle={() => setShowPreview((v) => !v)} testId="mbr-preview-toggle" />
            <HelpTip label="the preview" text="Shows the draft on this page exactly as it will be written, so you can check it before downloading anything." />
          </>
        }
      >
        <p>
          {mbrBasisText(projectLabel(project.meta), rec, "plain")} The document has one section per unit operation in process order, with automatic step numbers, parameter tables that show the TRD value and its source beside the batch record value, a time-limit table, sample tables from the sampling plan, and a "To be completed by the CMO" place for everything only the CMO can state. It states no filing category: the only wording is "Requires regulatory affairs assessment".
        </p>
        {rec.split && (
          <fieldset className="field" data-testid="mbr-part-choice">
            <legend>Which document</legend>
            <div className="row wrap">
              {([["whole", "Whole record (both parts)"], ["1", `Part 1${rec.split.part1DocRef?.trim() ? ` (${rec.split.part1DocRef.trim()})` : ""}`], ["2", `Part 2${rec.split.part2DocRef?.trim() ? ` (${rec.split.part2DocRef.trim()})` : ""}`]] as const).map(([v, label]) => (
                <label key={v} className="row">
                  <input type="radio" name="mbr-part" value={v} checked={partChoice === v} onChange={() => setPartChoice(v)} data-testid={`mbr-part-${v}`} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </DocumentOutput>

      <WordPanel
        openItems={tbd}
        choice={choice}
        doc={doc}
        content={content}
        project={project}
        generatedAt={generatedAt}
        fileBase={stem}
        guard={flow.guard}
        onExported={(template) => record("mbr-docx", template)}
        modes={GENERIC_MODES}
        tagData={(m) => m.buildDocumentTagData(doc, content, project)}
        testIdPrefix="mbr"
        buttonLabel="Download batch record (Word)"
        note={'"A template\'s headings" is offered for the gap assessment document only. For a tagged template, {title}, {banner}, {status}, {generated}, {meta}, {sections} and the project tags ({program}, {modality}, {sourceSite}, {targetSite} and the like) are filled, and {@body} or a section tag such as {@section_basis} brings in the batch record in your template\'s styles. The sections of each unit operation have their own tags, for example {@section_section_SC_01}.'}
      />

      <ExportHistory exports={exports} idPrefix="mbr-export-history" title="Export history" />

      {showPreview && <DocumentPreviewSection html={body} testId="mbr-preview" headingId="mbr-preview-h" />}

      {flow.dialog}
    </>
  );
}

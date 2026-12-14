import { buildExcipientAssessmentDocument, EXCIPIENT_OPTIONAL_SECTIONS, excipientBasisText, projectLabel, stampDocument, type ExcipientOptionalSection } from "@gap/engine";
import { excipientClasses, excipientWording } from "@gap/content";
import { EXCIPIENT_FORMAT_VERSION, type ExcipientAssessment } from "@gap/process-model";
import { renderHtmlPreview } from "@gap/renderers";
import { useMemo, useState } from "react";
import { APP_VERSION, documentFileStem } from "../../lib";
import { useContent, useStore } from "../../store";
import { useVersionStamp } from "../../version-ui";
import { BUILTIN_RECORD, ExportHistory, exportsOfDocument, GENERIC_MODES, useWordChoice, WordPanel } from "../shared/document-panels";
import { DocumentOutput, DocumentPreviewSection, ExportButton, PreviewToggle, useDownloadFlow, useExportRecorder } from "../shared/document-output";

const WORD_NOTE =
  "\"A template's headings\" is offered for the gap assessment document only: a saved heading placement names the gap document's sections. For a tagged template, {title}, {banner}, {status}, {generated}, {meta}, {sections} and the project tags ({program}, {modality}, {sourceSite}, {targetSite} and the like) are filled, and {@body} brings in the excipient assessment in your template's styles.";

/**
 * The Document tab of an excipient assessment: Word, HTML and Markdown from the same document, with a preview. The same rules as the other
 * documents: the drafting-aid notice is in every output, a download with open items is allowed after the person has seen the count, and
 * each download is written to the export history with the id of this assessment and the versions behind it. Nothing blocks a download.
 */
export function ExcipientOutput({ a }: { a: ExcipientAssessment }) {
  const project = useStore((s) => s.project)!;
  const content = useContent();
  // Fixed when the tab opens so the preview and every download of this visit carry the same time.
  const [generatedAt] = useState(() => new Date().toISOString());
  const [showPreview, setShowPreview] = useState(false);
  const [omit, setOmit] = useState<ExcipientOptionalSection[]>([]);

  const choice = useWordChoice();
  const versionStamp = useVersionStamp();
  const doc = useMemo(
    () => stampDocument(buildExcipientAssessmentDocument(content, project, a, { generatedAt, appVersion: APP_VERSION, wording: excipientWording, classes: excipientClasses, omit }), versionStamp),
    [content, project, a, generatedAt, omit, versionStamp],
  );
  const body = useMemo(() => (showPreview ? renderHtmlPreview(doc) : ""), [doc, showPreview]);
  const stem = documentFileStem(project.meta, "excipient", a.id);
  const tbd = doc.tbdCount ?? 0;

  const flow = useDownloadFlow(tbd, {
    description: `This assessment still lists ${tbd} open ${tbd === 1 ? "item" : "items"}. They are listed in the document as open, not as decided.`,
    testId: "ex-tbd-warning",
    goTestId: "ex-tbd-go",
  });
  const record = useExportRecorder(doc, {
    documentId: a.id,
    omittedSections: omit,
    versions: { catalog: content.versions.catalog, format: EXCIPIENT_FORMAT_VERSION },
  });

  const exports = exportsOfDocument(project.document.exports, (f) => f.startsWith("excipient-"), a.id, (project.excipients?.assessments.length ?? 0) === 1);

  return (
    <>
      <DocumentOutput
        prefix="ex"
        title="Excipient assessment document"
        headingId="ex-doc-h"
        testId="ex-document"
        openItems={tbd}
        done={flow.done}
        downloads={
          <>
            <ExportButton flow={flow} doc={doc} stem={stem} type="html" testId="ex-download-html" record={() => record("excipient-html", BUILTIN_RECORD)}>
              Download excipient assessment (HTML)
            </ExportButton>
            <ExportButton flow={flow} doc={doc} stem={stem} type="markdown" testId="ex-download-markdown" record={() => record("excipient-markdown", BUILTIN_RECORD)}>
              Download excipient assessment (Markdown)
            </ExportButton>
            <PreviewToggle open={showPreview} onToggle={() => setShowPreview((v) => !v)} testId="ex-preview-toggle" />
          </>
        }
      >
        <p>
          {excipientBasisText(projectLabel(project.meta))} It lists every excipient with what is known at the sending and the receiving site, where the two sites differ, the specification comparison, the links and the open items. It states no filing category.
        </p>
        <fieldset className="fs stack" data-testid="ex-doc-sections">
          <legend>Optional sections in this download</legend>
          <p className="muted small">The summary, the excipients and the open items are always in the document.</p>
          {EXCIPIENT_OPTIONAL_SECTIONS.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={!omit.includes(s.id)} data-testid={`ex-doc-section-${s.id}`} onChange={(e) => setOmit(e.target.checked ? omit.filter((x) => x !== s.id) : [...omit, s.id])} /> <span>{s.label}</span>
            </label>
          ))}
        </fieldset>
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
        onExported={(template) => record("excipient-docx", template)}
        modes={GENERIC_MODES}
        tagData={(m) => m.buildDocumentTagData(doc, content, project)}
        testIdPrefix="ex"
        buttonLabel="Download excipient assessment (Word)"
        note={WORD_NOTE}
      />

      <ExportHistory exports={exports} idPrefix="ex-export-history" title="Export history" />

      {showPreview && <DocumentPreviewSection html={body} testId="ex-preview" headingId="ex-preview-h" />}

      {flow.dialog}
    </>
  );
}

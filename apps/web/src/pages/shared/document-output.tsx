import { documentFingerprint, recordExport, type DocModel } from "@gap/engine";
import { PROCESS_MODEL_VERSION, type DocumentExport, type TemplateRecord } from "@gap/process-model";
import { DOCUMENT_CSS, renderHtml, renderMarkdown } from "@gap/renderers";
import { useRef, useState, type ReactNode } from "react";
import { DocPreview } from "../../DocPreview";
import { Modal } from "../../components";
import { download } from "../../lib";
import { useStore } from "../../store";

/**
 * The parts every Output page (gap assessment, excipient, risk, MBR, sampling, TRD) shares: the download flow with its open-items
 * question, the export-history entry, the card with the heading and the open-item line, and the preview section. Each page keeps its
 * own build of the document and its own options and intro text, and hands them in as children or props. A real difference between two
 * pages is an explicit prop here (the test ids, the wording of the question), never a hidden branch on the kind of document.
 *
 * GMP reason for one shared flow: a document with open items must never leave the tool without the person having seen the count, and
 * every download must land in the export history. With one copy of that rule it cannot be forgotten on the next document kind.
 */

/** What a person is told about open items on the card: the number the document will list. */
export const openItemsLine = (tbd: number): string => (tbd === 0 ? "No open items." : `${tbd} open ${tbd === 1 ? "item" : "items"} will be listed in the document.`);

const MIME = { html: "text/html;charset=utf-8", markdown: "text/markdown;charset=utf-8" } as const;

/** Saves the document as a file in the browser and returns the file name (the extension is part of it). */
export function downloadDocument(type: "html" | "markdown", doc: DocModel, stem: string): string {
  const file = `${stem}.${type === "html" ? "html" : "md"}`;
  download(file, type === "html" ? renderHtml(doc) : renderMarkdown(doc), MIME[type]);
  return file;
}

export interface OpenItemsQuestion {
  /** The sentence under the title: what is open, in the words of this kind of document. */
  description: string;
  /** Replaces the usual sentence in the box ("The download will record that N open items were listed"). */
  body?: ReactNode;
  testId: string;
  /** Only where a test needs to press "Download anyway" by id. */
  goTestId?: string;
}

/**
 * The download flow of one Output page. `guard(go)` runs `go` at once when nothing is open; otherwise it asks first (the person can go back
 * and answer, or download anyway; nothing blocks a download). `saved` says what happened once a download is in, and only says "recorded"
 * when the history really took the entry. Render `dialog` once, at the end of the page.
 */
export function useDownloadFlow(openCount: number, question: OpenItemsQuestion) {
  const [done, setDone] = useState("");
  const [pending, setPending] = useState<(() => void) | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const guard = (go: () => void) => {
    if (openCount > 0) {
      opener.current = document.activeElement as HTMLElement | null;
      setPending(() => go);
    } else go();
  };
  const saved = (file: string, problem?: string | null) =>
    setDone(problem ? `Saved ${file}. This download is not in the export history. ${problem}` : `Saved ${file}. The download is recorded in the export history below.`);
  const dialog = pending ? (
    <Modal open onOpenChange={(o) => !o && setPending(null)} title="Download with open items?" description={question.description} restoreFocus={() => opener.current}>
      <div className="stack">
        <p data-testid={question.testId}>
          {question.body ?? (
            <>
              The download will record that <strong>{openCount} open {openCount === 1 ? "item was" : "items were"}</strong> listed when it was made.
            </>
          )}
        </p>
        <div className="row end">
          <button type="button" className="btn" autoFocus onClick={() => setPending(null)}>
            Go back
          </button>
          <button
            type="button"
            className="btn primary"
            {...(question.goTestId ? { "data-testid": question.goTestId } : {})}
            onClick={() => {
              const go = pending;
              setPending(null);
              go();
            }}
          >
            Download anyway
          </button>
        </div>
      </div>
    </Modal>
  ) : null;
  return { guard, done, setDone, saved, dialog };
}

export type DownloadFlow = ReturnType<typeof useDownloadFlow>;

/**
 * Writes one download to the export history: who, when, format, template, which document, its fingerprint and the versions behind it.
 * `made` is the document that was really downloaded (the TRD evidence record is another document of the same TRD); the open-item count
 * recorded is always the one of the page's main document, as before.
 */
export function useExportRecorder(doc: DocModel, entry: { documentId: string; versions: Omit<NonNullable<DocumentExport["versions"]>, "processModel">; omittedSections?: readonly string[] }) {
  const update = useStore((s) => s.update);
  return (format: DocumentExport["format"], template: TemplateRecord, made: DocModel = doc): string | null =>
    update(
      (p, actor) =>
        recordExport(p, {
          at: new Date().toISOString(),
          by: actor.name,
          format,
          template,
          documentId: entry.documentId,
          fingerprint: documentFingerprint(made),
          tbdCount: doc.tbdCount ?? 0,
          ...(entry.omittedSections?.length ? { omittedSections: [...entry.omittedSections] } : {}),
          versions: { processModel: PROCESS_MODEL_VERSION, ...entry.versions },
        }),
      "Download recorded in the export history",
    );
}

/** A built-in-layout download button (HTML or Markdown): asks first when something is open, saves the file, records it, says so. */
export function ExportButton({ flow, doc, stem, type, record, testId, children }: { flow: DownloadFlow; doc: DocModel; stem: string; type: "html" | "markdown"; record: () => string | null; testId: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn"
      data-testid={testId}
      onClick={() =>
        flow.guard(() => {
          const file = downloadDocument(type, doc, stem);
          flow.saved(file, record());
        })
      }
    >
      {children}
    </button>
  );
}

/** "Show preview" / "Hide preview". */
export function PreviewToggle({ open, onToggle, testId }: { open: boolean; onToggle: () => void; testId: string }) {
  return (
    <button type="button" className="btn" aria-expanded={open} onClick={onToggle} data-testid={testId}>
      {open ? "Hide preview" : "Show preview"}
    </button>
  );
}

/**
 * The card of one document: the heading, the page's own intro and options (children), the row of downloads, the line with the number of
 * open items and the polite "Saved ..." message. `prefix` makes the test ids of the open-item line and the message; the card's own id and
 * test id are props because the excipient page predates the naming (`ex-doc-h`, `ex-document`).
 */
export function DocumentOutput({ prefix, title, openItems, openText, openExtra, done, downloads, children, headingId = `${prefix}-doc`, testId = `${prefix}-output` }: {
  prefix: string;
  title: string;
  openItems: number;
  /** Replaces "N open items will be listed in the document." (the bill of materials says "still to be stated"). */
  openText?: string;
  /** Said straight after the open-item sentence (the TRD says how many blank fields are counted apart). */
  openExtra?: ReactNode;
  done: string;
  /** The buttons of the card: ExportButton, PreviewToggle and whatever else the page offers. */
  downloads: ReactNode;
  children?: ReactNode;
  headingId?: string;
  testId?: string;
}) {
  return (
    <section className="card stack no-print" aria-labelledby={headingId} data-testid={testId}>
      <h2 id={headingId}>{title}</h2>
      {children}
      <div className="row wrap">{downloads}</div>
      <p className="small muted" data-testid={`${prefix}-open-count`}>
        {openText ?? openItemsLine(openItems)}
        {openExtra} The drafting-aid notice is in every output.
      </p>
      <div role="status" aria-live="polite">
        {done && <p data-testid={`${prefix}-done`}>{done}</p>}
      </div>
    </section>
  );
}

/** The preview of the document under the cards. `html` is built by renderHtmlBody, where every value passes through escapeHtml. */
export function DocumentPreviewSection({ html, testId, headingId, children }: { html: string; testId: string; headingId: string; children?: ReactNode }) {
  return (
    <section className="stack" aria-labelledby={headingId}>
      <h2 id={headingId} className="no-print">
        Document preview
      </h2>
      {children}
      <style>{DOCUMENT_CSS}</style>
      {/* Built from escaped text by renderHtmlBody (every value passes through escapeHtml). */}
      <DocPreview html={html} testId={testId} />
    </section>
  );
}

import { buildDocument, copyPlacements, stampDocument, trdLibraryUnits, type TrdMapping, type TrdPlacement } from "@gap/engine";
import type { HeadingMapping, TemplateMapping } from "@gap/docx";
import { useMemo, useState } from "react";
import { useDocx } from "../../docx-loader";
import { useAssessment, useContent, useStore } from "../../store";
import { useTemplates, type StoredTemplate } from "../../templates-store";
import { useTrdWriteupLibrary } from "../../trd-writeups-store";
import { useVersionStamp } from "../../version-ui";

/**
 * "Copy to the other document" (ease-of-use pass 3, row 13). A template keeps one heading set-up per document (the gap assessment's "Heading
 * placement", the TRD's "Match your headings"). This copies what fits from the saved set-up of this document to the other one and lists what did
 * not fit, so nobody has to start the second one from nothing. It replaces the other set-up only after a plain confirmation.
 */
export function CopyToOther({ t, from, unsaved }: { t: StoredTemplate; from: "gap" | "trd"; unsaved: boolean }) {
  const project = useStore((s) => s.project);
  const content = useContent();
  const a = useAssessment();
  const library = useTrdWriteupLibrary();
  const versionStamp = useVersionStamp();
  const { docx } = useDocx();
  const [generatedAt] = useState(() => new Date().toISOString());
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");
  const [notCopied, setNotCopied] = useState<string[]>([]);
  const [error, setError] = useState("");

  const doc = useMemo(() => (project && a ? stampDocument(buildDocument(content, project, a, generatedAt), versionStamp) : null), [content, project, a, generatedAt, versionStamp]);
  const gapBlocks = useMemo(() => (docx && doc ? docx.toolBlocks(doc) : []), [docx, doc]);
  const trdUnits = useMemo(() => trdLibraryUnits(library), [library]);
  const other = from === "gap" ? "TRD" : "gap assessment";
  const source = from === "gap" ? t.mapping?.headings.filter((h) => h.blocks.length) : t.trdMapping?.headings.filter((h) => h.units.length);
  const target = from === "gap" ? t.trdMapping?.headings.filter((h) => h.units.length) : t.mapping?.headings.filter((h) => h.blocks.length);
  const titleOf = (id: string) => (from === "gap" ? gapBlocks : trdUnits).find((x) => x.id === id)?.title ?? id;
  const ready = from === "trd" ? !!docx && !!doc : true;

  async function run() {
    setAsking(false);
    setError("");
    try {
      if (from === "gap") {
        const r = copyPlacements((t.mapping?.headings ?? []).map((h) => ({ headingIndex: h.headingIndex, ids: h.blocks, existing: h.existing })), new Set(trdUnits.map((u) => u.id)));
        const headings: TrdPlacement[] = r.placements
          .filter((p) => p.ids.length)
          .map((p) => ({ headingIndex: p.headingIndex, headingText: t.analysis.outline.find((h) => h.index === p.headingIndex)?.text ?? "", units: p.ids, existing: p.existing === "replace" ? "replace" : "keep" }));
        const trdMapping: TrdMapping = { headings, templateVersion: t.version };
        await useTemplates.getState().patch(t.id, { trdMapping });
        setMessage(`Copied ${r.copied.length} ${r.copied.length === 1 ? "section" : "sections"} to the TRD set-up for ${t.name}. Open "Match your headings" to check it.`);
        setNotCopied(r.notCopied.map(titleOf));
      } else {
        const r = copyPlacements((t.trdMapping?.headings ?? []).map((h) => ({ headingIndex: h.headingIndex, ids: h.units, existing: h.existing })), new Set(gapBlocks.map((b) => b.id)));
        const headings: HeadingMapping[] = t.analysis.outline.map((h) => {
          const p = r.placements.find((x) => x.headingIndex === h.index);
          return p && p.ids.length ? { headingIndex: h.index, blocks: p.ids, existing: p.existing === "replace" ? "replace" : "keep" } : { headingIndex: h.index, blocks: [], existing: "keep" };
        });
        const mapping: TemplateMapping = { headings, unmappedBlocks: t.mapping?.unmappedBlocks ?? "append" };
        await useTemplates.getState().patch(t.id, { mapping });
        setMessage(`Copied ${r.copied.length} ${r.copied.length === 1 ? "section" : "sections"} to the gap assessment set-up for ${t.name}. Open "Heading placement" to check it.`);
        setNotCopied(r.notCopied.map(titleOf));
      }
    } catch (e) {
      setError(`It could not be copied: ${(e as Error).message}`);
    }
  }

  const id = `copy-${from}`;
  return (
    <div className="stack" data-testid="copy-to-other">
      <div className="row wrap">
        <button
          type="button"
          className="btn"
          disabled={unsaved || !source?.length || !ready}
          aria-describedby={`${id}-why`}
          data-testid="copy-to-other-button"
          onClick={() => ((target?.length ?? 0) > 0 ? setAsking(true) : void run())}
        >
          Copy to the other document
        </button>
        <span id={`${id}-why`} className="small muted">
          {unsaved ? "Save this set-up first." : !source?.length ? "Nothing is placed here yet, so there is nothing to copy." : `Copies what fits to the ${other} set-up for this template.`}
        </span>
      </div>
      {asking && (
        <div className="notice stack" role="group" aria-label="Replace the other set-up?" data-testid="copy-to-other-confirm">
          <p>The {other} set-up for this template already has {target!.length} {target!.length === 1 ? "heading" : "headings"} with content. Copying replaces it.</p>
          <div className="row wrap">
            <button type="button" className="btn primary" data-testid="copy-to-other-yes" onClick={() => void run()}>
              Replace it with this copy
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Keep it as it is
            </button>
          </div>
        </div>
      )}
      <div role="status" aria-live="polite" data-testid="copy-to-other-result">
        {message && <p className="small">{message}</p>}
        {message && notCopied.length > 0 && (
          <p className="small">
            Not copied, because the {other} has no section with the same name ({notCopied.length}): {notCopied.join("; ")}. Place {notCopied.length === 1 ? "it" : "them"} by hand.
          </p>
        )}
        {message && notCopied.length === 0 && <p className="small">Everything fitted.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

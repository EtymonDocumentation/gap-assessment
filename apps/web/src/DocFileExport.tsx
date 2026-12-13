import { exportDocumentFile, exportedDocumentMessage } from "@gap/engine";
import { DOC_WORDS, type DocFileType } from "@gap/process-model";
import { useState, type ReactNode } from "react";
import { download, projectFileStem, today } from "./lib";
import type { ExportItem } from "./PageHeader";
import { useStore } from "./store";

/**
 * "Download this <document> as a file (JSON)" for a page's Export menu (ease-of-use pass 3, row 21), and the line that says what the file
 * holds once it is made. The file holds only this document (with the sources it cites); it is imported on the Home page.
 */
export function useDocFileExport(type: DocFileType, docId?: string): { item: ExportItem; note: ReactNode } {
  const project = useStore((s) => s.project);
  const [message, setMessage] = useState("");
  const onSelect = () => {
    if (!project) return;
    try {
      const file = exportDocumentFile(project, type, docId);
      const name = `${projectFileStem(project.meta)}-${type}${docId ? `-${docId.toLowerCase()}` : ""}-${today()}.json`;
      download(name, JSON.stringify(file, null, 2), "application/json");
      setMessage(exportedDocumentMessage(name, file));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  // The menu item is short; the line after the download says what the file holds.
  const words = type === "gap" ? "gap assessment" : type === "trd" ? "TRD" : DOC_WORDS[type].one;
  return {
    item: { label: `Download this ${words} as a file (JSON)`, onSelect, testId: `${type}-file-export` },
    note: (
      <div role="status" data-testid="doc-file-export-note" className="no-print">
        {message && <p className="notice">{message}</p>}
      </div>
    ),
  };
}

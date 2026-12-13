import {
  DOC_WORDS,
  documentImportOptions,
  documentsOfType,
  holdsOf,
  holdsText,
  readImportFile,
  reasonProblem,
  type DocumentFile,
  type ReadFile,
} from "@gap/engine";
import type { Project } from "@gap/process-model";
import { parseProject } from "@gap/process-model";
import { useEffect, useRef, useState } from "react";
import { Modal } from "../components";
import { SERVER_MODE } from "../server/mode";
import * as api from "../server/api";
import { ensureSaved, loadList, openProject, useSync } from "../server/sync";
import { useIsRemote } from "../server/ServerUi";
import { useStore } from "../store";

type Choice = "" | "new" | "replace" | "add";

/** What each option does, in one line each. Shown under the options and never chosen for the person. */
const PROJECT_LINES: Record<"new" | "replace", string> = {
  new: "Import as a new project: the file becomes its own project. Nothing that exists is changed.",
  replace: "Replace an existing project: the contents of a project you choose are swapped for the file. Its earlier state is kept in its version history.",
};

const sameDoc = (f: DocumentFile) => (f.docType === "gap" ? "gap assessment" : DOC_WORDS[f.docType].one);

/**
 * The Home page "Import a project" section (ease-of-use pass 3, rows 19 to 21). A file is read first and checked; then the person chooses what
 * to do with it. Nothing is preselected. Replacing needs a project, a confirm and a reason (the reason is logged and the replaced state is
 * saved as a version first). A file that holds one document can be added to a project, replace the same kind of document in it, or start a
 * new project.
 */
export function ImportSection() {
  const { project, importProject, importDocument, importDocumentAsNew, replaceOpenProject, viewing } = useStore();
  const listNote = useStore((s) => s.listNote);
  const sync = useSync();
  const remote = SERVER_MODE && useIsRemote();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [read, setRead] = useState<ReadFile | null>(null);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<Choice>("");
  const [targetId, setTargetId] = useState("");
  const [docId, setDocId] = useState("");
  const [target, setTarget] = useState<Project | null>(null);
  const [targetError, setTargetError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; lines: string[] } | null>(null);

  // The projects the person can pick from: the saved projects on the server, or the one project this browser keeps.
  const targets: { id: string; title: string }[] = remote ? sync.list.map((x) => ({ id: x.id, title: x.title })) : project ? [{ id: project.meta.id, title: project.meta.title }] : [];
  const openId = remote ? sync.projectId : (project?.meta.id ?? null);

  useEffect(() => {
    if (remote && sync.listState === "idle") void loadList();
  }, [remote, sync.listState]);

  // The project that is chosen is read, so the page can say what it holds before anything changes.
  useEffect(() => {
    setTarget(null);
    setTargetError("");
    setDocId("");
    if (!targetId) return;
    if (targetId === openId) {
      setTarget(project);
      return;
    }
    let live = true;
    api
      .getProject(targetId)
      .then((r) => {
        if (live) setTarget(parseProject(r.project));
      })
      .catch((e: Error) => {
        if (live) setTargetError(`That project could not be read: ${e.message}`);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, openId]);
  // Keep the open project's own copy fresh (it is the one that is edited).
  useEffect(() => {
    if (targetId && targetId === openId) setTarget(project);
  }, [project, targetId, openId]);

  const reset = () => {
    setChoice("");
    setTargetId("");
    setDocId("");
    setReason("");
    setReasonError("");
    setConfirmOpen(false);
  };

  const onFile = async (f: File) => {
    setDone(null);
    useStore.setState({ listNote: null });
    reset();
    setFileName(f.name);
    try {
      setRead(readImportFile(await f.text()));
      setError("");
    } catch (e) {
      setRead(null);
      setError((e as Error).message);
    }
  };

  const docFile = read?.kind === "document" ? read.file : null;
  const docOptions = docFile && target ? documentImportOptions(target, docFile) : null;
  const projectChosen = choice === "replace" || choice === "add";

  /** Opens the chosen project when it is another saved project (the work is done on the open project). */
  const makeOpen = async (): Promise<string | null> => {
    if (!targetId) return "Choose the project first.";
    if (targetId !== openId) {
      try {
        await openProject(targetId);
      } catch (e) {
        return `That project could not be opened: ${(e as Error).message}`;
      }
    }
    return null;
  };

  const finish = async (text: string, lines: string[]) => {
    setDone({ text, lines });
    reset();
    setRead(null);
    if (remote) await ensureSaved().catch(() => null);
  };

  const importNew = async () => {
    if (!read) return;
    // One project in this browser: a new import takes its place, so the person says so first (the server keeps every project).
    if (!remote && project && !window.confirm("This replaces the project currently open in this browser. Export it first if you want to keep it. Continue?")) return;
    useStore.setState({ listNote: null });
    if (remote && sync.listState !== "ready") await loadList();
    const titles = useSync.getState().list.map((x) => x.title);
    if (read.kind === "project") {
      const r = await importProject(read.project, titles);
      if (r.error !== null) return setError(r.error);
      const text = r.title === r.fileTitle ? `Imported: ${r.fileTitle}` : `Imported: ${r.fileTitle}. A project with this name is already listed, so this one is called ${r.title}.`;
      useStore.setState({ listNote: { text } });
      setError("");
      reset();
      setRead(null);
      if (remote) {
        const id = await ensureSaved().catch(() => null);
        if (id) useStore.setState({ listNote: { text, newId: id } });
      }
      return;
    }
    const r = await importDocumentAsNew(read.file, titles);
    if (r.error !== null) return setError(r.error);
    setError("");
    await finish(`Made a new project from ${fileName}. ${r.report.summary}`, r.report.notLinked);
  };

  const runReplace = async () => {
    const bad = reasonProblem(reason);
    if (bad) return setReasonError(bad);
    setBusy(true);
    try {
      const opened = await makeOpen();
      if (opened) return setReasonError(opened);
      if (read?.kind === "project") {
        const r = await replaceOpenProject(read.project, fileName, reason);
        if (r.error !== null) return setReasonError(r.error);
        setConfirmOpen(false);
        await finish(`Replaced the project with the contents of ${fileName}. It held ${r.result.before}; it now holds ${r.result.after}. The earlier state is saved in the version history as ${r.result.savedVersion}.`, []);
      } else if (docFile) {
        const r = await importDocument(docFile, { mode: "replace", ...(docId ? { targetId: docId } : {}), reason });
        if (r.error !== null) return setReasonError(r.error);
        setConfirmOpen(false);
        await finish(r.report.summary + (r.report.savedVersion ? ` The earlier state is saved in the version history as ${r.report.savedVersion}.` : ""), [...r.report.alsoAdded, ...r.report.notLinked]);
      }
    } finally {
      setBusy(false);
    }
  };

  const runAdd = async () => {
    if (!docFile) return;
    setBusy(true);
    try {
      const opened = await makeOpen();
      if (opened) return setError(opened);
      const r = await importDocument(docFile, { mode: "add" });
      if (r.error !== null) return setError(r.error);
      setError("");
      await finish(r.report.summary, [...r.report.alsoAdded, ...r.report.notLinked]);
    } finally {
      setBusy(false);
    }
  };

  // What the confirm says will change.
  const beforeText = target ? holdsText(holdsOf(target)) : "";
  const fileHolds = read?.kind === "project" ? holdsText(holdsOf(read.project)) : (docFile?.holds ?? "");
  const replaceDocTarget = docFile && docFile.docType !== "gap" && target ? documentsOfType(target, docFile.docType).find((d) => d.id === docId) : undefined;

  // The one button that goes on, and why it cannot yet.
  let action: { label: string; run: () => void; problem: string } | null = null;
  if (read) {
    if (choice === "new") action = { label: "Import as a new project", run: () => void importNew(), problem: "" };
    else if (choice === "replace") {
      const needDoc = docFile && docFile.docType !== "gap" && !docId;
      action = {
        label: "Replace…",
        run: () => {
          setReason("");
          setReasonError("");
          setConfirmOpen(true);
        },
        problem: !targetId ? "Choose which project first." : !target ? "Reading that project…" : needDoc ? `Choose which ${sameDoc(docFile)} is replaced.` : docFile && docFile.docType === "gap" && !docOptions?.gapHasContent ? "This project has no gap assessment yet. Choose Add instead." : "",
      };
    } else if (choice === "add") {
      action = {
        label: "Add to the project",
        run: () => void runAdd(),
        problem: !targetId ? "Choose which project first." : !target ? "Reading that project…" : docOptions && !docOptions.canAdd ? "This project already has a gap assessment. Choose Replace to put the one in the file in its place." : "",
      };
    }
  }

  return (
    <section className="card stack" aria-labelledby="import-h">
      <h2 id="import-h">Import a project or a document</h2>
      <p className="muted small">Opens a file (JSON) that you exported from this tool: a whole project, or one document. It is checked when it opens, before anything changes.</p>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="visually-hidden"
        id="import-file"
        aria-label="Project or document JSON file to import"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void onFile(f);
        }}
      />
      <div className="row wrap">
        <button className="btn" onClick={() => fileRef.current?.click()}>
          {read ? "Choose a different file…" : "Choose a file…"}
        </button>
      </div>
      {error && (
        <p className="error" role="alert" data-testid="import-error">
          {error}
        </p>
      )}

      {read && (
        <div className="stack" data-testid="import-choice">
          <p data-testid="import-file-holds">
            <strong>{fileName}</strong> {read.kind === "project" ? <>holds the whole project “{read.project.meta.title}”: {fileHolds}.</> : <>holds {fileHolds}.</>}
          </p>
          <fieldset className="fs stack">
            <legend>What should happen with this file?</legend>
            {read.kind === "project" ? (
              <>
                <label className="check">
                  <input type="radio" name="import-choice" value="new" checked={choice === "new"} data-testid="import-choice-new" onChange={() => setChoice("new")} />
                  <span>Import as a new project</span>
                </label>
                <label className="check">
                  <input type="radio" name="import-choice" value="replace" checked={choice === "replace"} data-testid="import-choice-replace" onChange={() => setChoice("replace")} />
                  <span>Replace an existing project</span>
                </label>
              </>
            ) : (
              <>
                <label className="check">
                  <input type="radio" name="import-choice" value="add" checked={choice === "add"} data-testid="import-choice-add" onChange={() => setChoice("add")} />
                  <span>Add it to a project</span>
                </label>
                <label className="check">
                  <input type="radio" name="import-choice" value="replace" checked={choice === "replace"} data-testid="import-choice-replace" onChange={() => setChoice("replace")} />
                  <span>Replace the {sameDoc(read.file)} in a project</span>
                </label>
                <label className="check">
                  <input type="radio" name="import-choice" value="new" checked={choice === "new"} data-testid="import-choice-new" onChange={() => setChoice("new")} />
                  <span>Start a new project from it</span>
                </label>
              </>
            )}
          </fieldset>
          <ul className="small muted plain-list" data-testid="import-choice-help">
            {read.kind === "project" ? (
              <>
                <li>{PROJECT_LINES.new}</li>
                <li>{PROJECT_LINES.replace}</li>
              </>
            ) : (
              <>
                <li>Add it to a project: the {sameDoc(read.file)} is added next to what the project already has. Nothing that exists is changed.</li>
                <li>Replace the {sameDoc(read.file)} in a project: the one you choose is swapped for the one in the file. The earlier state is kept in the project’s version history.</li>
                <li>Start a new project from it: a new project is made that holds just this document.</li>
              </>
            )}
          </ul>

          {projectChosen && (
            <div className="stack">
              {targets.length === 0 ? (
                <p className="notice" data-testid="import-no-projects">
                  There is no project to {choice === "add" ? "add it to" : "replace"} yet. Choose “Import as a new project” to start one.
                </p>
              ) : (
                <label className="field compact">
                  <span>{choice === "add" ? "Which project is it added to?" : "Which project is replaced?"}</span>
                  <select value={targetId} data-testid="import-target" onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Choose a project…</option>
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {targetError && (
                <p className="error" role="alert">
                  {targetError}
                </p>
              )}
              {choice === "replace" && docFile && docFile.docType !== "gap" && target && (
                <label className="field compact">
                  <span>Which {sameDoc(docFile)} is replaced?</span>
                  <select value={docId} data-testid="import-target-doc" onChange={(e) => setDocId(e.target.value)}>
                    <option value="">Choose one…</option>
                    {documentsOfType(target, docFile.docType).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {choice === "replace" && docFile && docFile.docType !== "gap" && target && documentsOfType(target, docFile.docType).length === 0 && (
                <p className="notice">This project has no {DOC_WORDS[docFile.docType].one} to replace. Choose “Add it to a project” instead.</p>
              )}
              {choice === "replace" && target && (read.kind === "project" || docId || docFile?.docType === "gap") && (
                <p className="notice" data-testid="import-what-changes">
                  {read.kind === "project"
                    ? `This will replace what the project “${target.meta.title}” holds (${beforeText}) with what the file holds (${fileHolds}).`
                    : docFile?.docType === "gap"
                      ? `This will replace the gap assessment of “${target.meta.title}” with the one in the file.`
                      : `This will replace ${replaceDocTarget?.label ?? "the document"} in “${target.meta.title}” with ${docFile?.name}. The rest of the project stays as it is.`}
                </p>
              )}
              {choice === "add" && target && docFile && (
                <p className="notice" data-testid="import-what-changes">
                  {`The project “${target.meta.title}” holds ${beforeText}. ${docFile.name} will be added.`}
                </p>
              )}
            </div>
          )}

          {action && (
            <div className="row wrap">
              <button className="btn primary" disabled={!!action.problem || busy || !!viewing} onClick={action.run} data-testid="import-go">
                {action.label}
              </button>
              {action.problem && <span className="small muted" data-testid="import-problem">{action.problem}</span>}
            </div>
          )}
        </div>
      )}

      {/* Without a My projects list (one project in this browser) the line sits here; with one, the list shows it beside the new row. */}
      <div role="status" data-testid="import-result" className="stack">
        {!remote && listNote && <p className="notice">{listNote.text}</p>}
        {done && (
          <div className="stack">
            <p className="notice" data-testid="import-done">
              {done.text}
            </p>
            {done.lines.length > 0 && (
              <ul className="plain-list" data-testid="import-not-linked">
                {done.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <Modal
        open={confirmOpen}
        onOpenChange={(o) => !busy && setConfirmOpen(o)}
        title="Replace now?"
        description="The earlier state is saved in the version history first, so it can be got back. Say why it is replaced; the reason is logged."
        focusDialog
      >
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void runReplace();
          }}
        >
          {target && (
            <p data-testid="replace-summary">
              {read?.kind === "project"
                ? `“${target.meta.title}” holds ${beforeText}. The file ${fileName} holds ${fileHolds}. After this, the project holds what the file holds.`
                : `${docFile?.docType === "gap" ? "The gap assessment" : (replaceDocTarget?.label ?? "The document")} in “${target.meta.title}” is replaced with ${docFile?.name}.`}
            </p>
          )}
          <label className="field">
            <span>Reason (required)</span>
            <textarea value={reason} rows={3} data-testid="replace-reason" onChange={(e) => {
                setReason(e.target.value);
                // The red line goes as soon as the reason is valid.
                if (!reasonProblem(e.target.value)) setReasonError("");
              }} />
          </label>
          {reasonError && (
            <p className="error" role="alert">
              {reasonError}
            </p>
          )}
          <div className="row end">
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn danger" disabled={busy} data-testid="replace-confirm">
              Replace
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

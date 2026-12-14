import { useState } from "react";
import { Modal } from "../../components";

const EMPTY_REASON = "Write a short reason. It is kept in the change log.";

/**
 * "Why are you removing it?" for the excipient assessment's deletions. Everything can be removed, and the reason is kept in the change log
 * (nothing is undeletable, and nothing disappears without a trace). Cancel has the focus first, so a stray Enter keeps the data.
 * An empty reason is said in words next to the box; the dialog stays open.
 */
export function ReasonDialog({ title, description, confirmLabel, keepLabel, testId, onConfirm, onClose, restoreFocus, question, minLength = 1, maxLength, multiline, shortMessage = EMPTY_REASON }: {
  title: string;
  description: string;
  confirmLabel: string;
  keepLabel: string;
  testId: string;
  /** Returns the engine's message when it refuses, or null when it is done. */
  onConfirm: (reason: string) => string | null;
  onClose: () => void;
  restoreFocus?: () => HTMLElement | null;
  /** The label of the reason box when "Why are you removing it?" does not fit (a version says which version). */
  question?: string;
  /** The shortest reason the engine accepts; a shorter one stops with `shortMessage`. Default: any non-blank text. */
  minLength?: number;
  /** The longest reason the engine accepts: the box stops typing there. */
  maxLength?: number;
  /** A two-line box instead of a single line, for reasons that run to a sentence. */
  multiline?: boolean;
  shortMessage?: string;
}) {
  const [why, setWhy] = useState("");
  const [msg, setMsg] = useState("");
  const change = (value: string) => {
    setWhy(value);
    // The red line goes as soon as the reason is good enough (it must not stay beside a valid answer).
    if (value.trim().length >= minLength) setMsg("");
  };
  const field = {
    value: why,
    maxLength,
    "data-testid": `${testId}-reason`,
    "aria-describedby": msg ? `${testId}-msg` : undefined,
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={title} description={description} {...(restoreFocus ? { restoreFocus } : {})}>
      <label className="field">
        <span>
          {question ?? (
            <>
              Why are you removing it? <span className="muted">(kept in the log)</span>
            </>
          )}
        </span>
        {multiline ? <textarea rows={2} {...field} onChange={(e) => change(e.target.value)} /> : <input {...field} onChange={(e) => change(e.target.value)} />}
      </label>
      {msg && (
        <p className="error" role="alert" id={`${testId}-msg`} data-testid={`${testId}-msg`}>
          {msg}
        </p>
      )}
      <div className="row end">
        <button type="button" className="btn" autoFocus onClick={onClose} data-testid={`${testId}-keep`}>
          {keepLabel}
        </button>
        <button
          type="button"
          className="btn danger"
          data-testid={`${testId}-confirm`}
          onClick={() => {
            if (why.trim().length < minLength) return setMsg(shortMessage);
            const err = onConfirm(why.trim());
            if (err) setMsg(err);
            else onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

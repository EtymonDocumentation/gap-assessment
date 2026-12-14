export type SourceType =
  | "interview_answer"
  | "user_entry"
  | "imported_file"
  | "catalog_rule"
  | "document_reference"
  /** Reserved for a future backend document-extraction service. Never written by the PoC. */
  | "ai_extraction"
  /** Reserved for a future backend author-interview assistant. Never written by the PoC. */
  | "ai_suggestion";

export interface DocRef {
  docType: string;
  identifier: string;
  title?: string;
  version?: string;
}

export interface Source {
  id: string;
  type: SourceType;
  label: string;
  responder?: { name: string; role?: string };
  date: string;
  file?: { name: string; sha256: string };
  docRef?: DocRef;
  /** Set when an answer is re-answered; the superseded source no longer supports any entry. */
  supersededBy?: string;
}

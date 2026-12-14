/** Who is acting and when. Passed explicitly so engine functions stay pure and testable. */
export interface Actor {
  name: string;
  role?: string;
  at: string;
}

// ------------------------------------------------------------------ version history (schema 1.30.0)

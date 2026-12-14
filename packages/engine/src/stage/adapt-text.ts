/** The {{validated wording|other wording}} markers of content texts. Own file so content.ts can use it without importing stage.ts (breaks the content <-> stage cycle). */
const VARIANT = /\{\{([^{}|]*)\|([^{}]*)\}\}/g;

/** Resolves {{validated|other}} markers: the first variant for a validated source, the second otherwise. */
export function adaptText(text: string, validated: boolean): string {
  return text.includes("{{") ? text.replace(VARIANT, (_m, a: string, b: string) => (validated ? a : b)) : text;
}

import { TRD_ADDITIONAL_HEADING, TRD_FRONT_UNIT, TRD_TO_COMPLETE_TEXT, UNPLACED_OUT_NOTE, UNPLACED_UNDECIDED_NOTE, nearestAnchor, trdHeadingPlan, type DocModel, type DocSection, type UnplacedChoice, type UnplacedChoices } from "@gap/engine";
import type { TemplateRecord } from "@gap/process-model";
import { BUILTIN_TEMPLATE_VERSION } from "./version";
import { DOCUMENT_CLOSE, createBuiltin, documentOpen } from "./builtin";
import { TemplateError } from "./errors";
import { DocPackage } from "./docpkg";
import { finalisePackage, type FinaliseInput } from "./finalise";
import { builtinFrontXml } from "./front";
import { classifyBody, deriveSectPrs, pageFromSectPr, type BodyItem } from "./inspect";
import { FRONT_BLOCK_ID, FRONT_BLOCK_TITLE, mappingReport, toolBlocks } from "./mapping";
import { CT, Pkg, REL } from "./package";
import { splitDocument, splitParagraph, type BodySplit } from "./scan";
import { StyleTable, builtinStylesXml, parseNumbering } from "./styles";
import { fillTemplate, inspectTags, NOT_AVAILABLE } from "./templater";
import { sectionTagName } from "./tags";
import { FIGURE_DPI, type OutlineHeading, type RenderDocxInput, RenderDocxResult, TemplateAnalysis, TemplateMapping, type TrdRenderInput } from "./types";
import { WriterCtx, figureKey, bannerPara, frontXml, headingPara, notePara, para, sectionHeadingText, sectionXml, textRuns } from "./writer";
import { cleanXmlText, decodeXml, parseXml } from "./xml";

const OUT_OF_MAPPING_HEADING = "Additional content not mapped to a template heading";
const FLAG_TEXT = "[No content from the gap assessment tool is mapped to this heading. To be completed.]";

// ------------------------------------------------------------------ helpers on paragraph xml

/** A dropped paragraph that ended a section keeps its section properties, so the page layout does not change. */
function keepSectionBreak(xml: string): string {
  const p = splitParagraph(xml);
  return p ? `${p.open}${p.pPr}</w:p>` : "";
}

/** The text of the w:t elements of a part, one line per paragraph. */
export function textOfXml(xml: string): string {
  return xml
    .split("</w:p>")
    .map((p) =>
      [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((m) => (m[1] !== undefined ? decodeXml(m[1]) : "\t")).join(""),
    )
    .join("\n");
}

// ------------------------------------------------------------------ pieces shared by the modes

function finaliseInput(input: RenderDocxInput, record: TemplateRecord): FinaliseInput {
  return {
    doc: input.doc,
    mode: input.mode,
    templateName: record.name,
    templateVersion: record.version,
    templateSha256: record.sha256,
    generatedAt: input.generatedAt,
    ...(input.dataPart ? { dataPart: input.dataPart } : {}),
  };
}

/** What closes every document: a note for left-out content and the banner. */
function endMatter(ctx: WriterCtx, omitted: string[] = [], what = "tool content", notChosen: string[] = []): string {
  let out = "";
  // "By choice" only for what the person chose to leave out; content with no heading and no choice is named as that (never as a choice).
  if (omitted.length) out += notePara(`The following ${what} was ${UNPLACED_OUT_NOTE}: ${omitted.join("; ")}.`);
  if (notChosen.length) out += notePara(`The following ${what} was ${UNPLACED_UNDECIDED_NOTE}: ${notChosen.join("; ")}.`);
  return out + bannerPara(ctx.doc.banner);
}

function allSections(ctx: WriterCtx, firstOnNewPage = false): string {
  return ctx.doc.sections.map((s, i) => sectionXml(ctx, s, { headingLevel: 1, pageBreakBefore: firstOnNewPage && i === 0 })).join("");
}

/** The banner must be in the body of every output. A last check on what is about to be written. */
function assertBanner(documentXml: string, banner: string): void {
  if (!textOfXml(documentXml).includes(banner)) throw new Error("Internal error: the drafting-aid notice is missing from the generated document.");
}

interface OpenedTemplate {
  dp: DocPackage;
  split: BodySplit;
  ctx: WriterCtx;
  numbering: string | undefined;
  styles: StyleTable;
}

/** Opens the (already sanitised) customer package and prepares the writer for its styles, numbering and page. */
function openTemplate(doc: DocModel, bytes: Uint8Array): OpenedTemplate {
  const dp = DocPackage.open(Pkg.fromBytes(bytes));
  const mainXml = dp.mainXml();
  parseXml(mainXml, dp.mainName);
  const split = splitDocument(mainXml);
  const stylesPart = dp.partOf(REL.styles);
  let stylesXml = stylesPart ? dp.pkg.text(stylesPart) : undefined;
  if (!stylesXml) {
    stylesXml = builtinStylesXml();
    dp.setPart("word/styles.xml", stylesXml, CT.styles, REL.styles);
  }
  const styles = StyleTable.parse(stylesXml);
  const numPart = dp.partOf(REL.numbering);
  const numbering = numPart ? dp.pkg.text(numPart) : undefined;
  const page = pageFromSectPr(split.sectPr);
  const ctx = new WriterCtx({ doc, styles, page, sectPrs: page.startsLandscape || !split.sectPr ? undefined : deriveSectPrs(split.sectPr), numberingXml: numbering });
  return { dp, split, ctx, numbering, styles };
}

function writeBody(dp: DocPackage, split: BodySplit, body: string, banner: string): void {
  const xml = split.head + body + (split.sectPr ?? "") + split.tail;
  assertBanner(xml, banner);
  parseXml(xml, "generated document");
  dp.setMainXml(xml);
}

// ------------------------------------------------------------------ built-in

function renderBuiltin(input: RenderDocxInput, record: TemplateRecord, pics: Pictures): Uint8Array {
  const { doc } = input;
  // Only the built-in default gets the upgraded look; the other kinds of Word document keep the customer's own look.
  const { dp, ctx, sectPr, numbering } = createBuiltin(doc, { upgraded: true });
  ctx.figureImages = pics;
  const body = builtinFrontXml(ctx) + allSections(ctx, true) + endMatter(ctx);
  const xml = documentOpen() + body + sectPr + DOCUMENT_CLOSE;
  assertBanner(xml, doc.banner);
  dp.setMainXml(xml);
  finalisePackage(dp, ctx, finaliseInput(input, record), numbering);
  return dp.commit();
}

// ------------------------------------------------------------------ their look

function renderTheirLook(input: RenderDocxInput, record: TemplateRecord, bytes: Uint8Array, pics: Pictures): Uint8Array {
  const { doc } = input;
  const { dp, split, ctx, numbering } = openTemplate(doc, bytes);
  ctx.figureImages = pics;
  writeBody(dp, split, frontXml(ctx, { banner: true }) + allSections(ctx) + endMatter(ctx), doc.banner);
  finalisePackage(dp, ctx, finaliseInput(input, record), numbering);
  return dp.commit();
}

// ------------------------------------------------------------------ mapped

interface Item {
  kind: "heading" | "para" | "table" | "other";
  xml: string;
  headingIndex?: number;
  /** A real paragraph, table or picture (not a section break or an empty paragraph). */
  content: boolean;
  sectionBreak: boolean;
}

function itemsOf(items: BodyItem[]): Item[] {
  return items.map((it) => ({
    kind: it.kind,
    xml: it.chunk.xml,
    headingIndex: it.headingIndex,
    sectionBreak: !!it.para?.hasSectPr,
    content: it.kind === "table" || (it.kind === "para" && !it.para!.hasSectPr && (it.para!.text.trim() !== "" || it.para!.hasDrawing)),
  }));
}

/** Content of one tool block. `level` is the heading level of the sections' own headings. */
function blockContent(ctx: WriterCtx, id: string, o: { sub: boolean; level: number; anchorIds?: number[] }): string {
  if (id === FRONT_BLOCK_ID) {
    return (o.sub ? headingPara(ctx, o.level, FRONT_BLOCK_TITLE, { noNumber: true }) : "") + frontXml(ctx, { banner: false });
  }
  const s = ctx.doc.sections.find((x) => x.id === id)!;
  if (o.sub) return sectionXml(ctx, s, { headingLevel: o.level, headingText: sectionHeadingText(s, false), subLevel: o.level + 1, noNumber: true });
  return sectionXml(ctx, s, { headingLevel: o.level - 1, noHeading: true, subLevel: o.level });
}

interface MappedResult {
  body: string;
  /** Content the person chose to leave out. */
  omitted: string[];
  /** Content with no heading and no choice (only when a file is made without the app's question). */
  notChosen: string[];
  warnings: string[];
}

/** The mapping algorithm, shared by Word and PDF templates (a PDF has only headings, no customer text). */
function assembleMapped(ctx: WriterCtx, items: Item[], outline: OutlineHeading[], mapping: TemplateMapping, pdf: boolean, unplaced?: UnplacedChoices): MappedResult {
  const doc = ctx.doc;
  const warnings: string[] = [];
  const entries = new Map(mapping.headings.map((h) => [h.headingIndex, h]));
  const used = new Set<string>();
  const out: string[] = [bannerPara(doc.banner)];

  // What each unplaced block does: the person's own choice; with none, the older whole-document setting (append / omit) as it was stored.
  const all = toolBlocks(doc);
  const placedAt = new Map<string, number>();
  for (const e of mapping.headings) for (const id of e.blocks) if (!placedAt.has(id)) placedAt.set(id, e.headingIndex);
  // When the caller passes choices at all (the app always does), a block without one is NOT decided: it is not written and is reported as such.
  const choiceOf = (id: string): UnplacedChoice | "none" => (unplaced ? (unplaced[id] ?? "none") : mapping.unmappedBlocks === "omit" ? "out" : "end");
  // "Under the nearest heading": the closest placed block before it in the document's order, else the closest after, else the first heading.
  const extra = new Map<number, { before: string[]; after: string[] }>();
  const order = all.map((b) => b.id);
  for (const b of all) {
    if (placedAt.has(b.id) || choiceOf(b.id) !== "nearest" || !outline.length) continue;
    const at = nearestAnchor(order, placedAt, b.id);
    const hi = at?.key ?? outline[0]!.index;
    const e = extra.get(hi) ?? { before: [], after: [] };
    (at?.side === "after" ? e.before : e.after).push(b.id);
    extra.set(hi, e);
  }

  for (let i = 0; i < items.length; ) {
    const it = items[i]!;
    if (it.kind !== "heading") {
      out.push(it.xml);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < items.length && items[j]!.kind !== "heading") j++;
    const region = items.slice(i + 1, j);
    const heading = outline[it.headingIndex!]!;
    const entry = entries.get(heading.index);
    const x = extra.get(heading.index);
    const own = entry?.blocks ?? [];
    const ids = x ? [...x.before, ...own, ...x.after] : own;
    // A heading that held nothing of the tool's keeps the template's own text when content is put under it as the nearest heading.
    const existing = x && !own.length ? "keep" : (entry?.existing ?? "keep");
    const level = heading.level;
    const regionXml = region.map((r) => r.xml).join("");

    if (!ids.length) {
      out.push(it.xml, regionXml);
      if (existing === "flag" || pdf) {
        if (pdf && existing === "keep") warnings.push(`The PDF template has no text of its own to keep under "${heading.text}", so the heading is marked as still to be completed.`);
        out.push(para(textRuns(FLAG_TEXT, { b: true, highlight: "yellow" })));
      }
    } else {
      const sectionIds = ids.filter((id) => id !== FRONT_BLOCK_ID);
      const single = ids.length === 1;
      out.push(it.xml);
      if (existing === "keep") out.push(regionXml);
      else {
        // The customer's own text is replaced by choice; section breaks are kept so the page layout does not change.
        if (region.some((r) => r.content)) warnings.push(`The template's own text under "${heading.text}" was replaced by tool content, as chosen.`);
        for (const r of region) if (r.sectionBreak) out.push(keepSectionBreak(r.xml));
      }
      for (const id of ids) {
        used.add(id);
        out.push(blockContent(ctx, id, { sub: !single, level: level + 1 }));
      }
    }
    i = j;
  }

  const unmapped = all.filter((b) => !used.has(b.id));
  const omitted: string[] = [];
  const notChosen: string[] = [];
  const atEnd = unmapped.filter((b) => choiceOf(b.id) === "end");
  if (atEnd.length) {
    out.push(headingPara(ctx, 1, OUT_OF_MAPPING_HEADING, { noNumber: true }));
    for (const b of atEnd) out.push(blockContent(ctx, b.id, { sub: true, level: 2 }));
  }
  for (const b of unmapped) {
    const c = choiceOf(b.id);
    if (c === "out") omitted.push(b.title);
    else if (c === "none") notChosen.push(b.title);
  }
  return { body: out.join(""), omitted, notChosen, warnings };
}

function checkMapping(analysis: TemplateAnalysis, mapping: TemplateMapping, doc: DocModel): void {
  const errors = mappingReport(analysis, mapping, doc).errors;
  if (errors.length) throw new TemplateError(`The heading mapping has problems and cannot be used yet: ${errors.join(" ")}`);
}

// ------------------------------------------------------------------ mapped, the TRD

// One definition in the engine (the preview, HTML and Markdown say the same words); kept exported here for callers that import them from here.
export { TRD_ADDITIONAL_HEADING, TRD_TO_COMPLETE_TEXT };

interface TrdMappedResult extends MappedResult {
  /** Headings left with "[To be completed.]". */
  toComplete: string[];
}

/** One unit of the TRD under a heading. Pictures are numbered again in the order they are written, so no number is skipped when content is left out. */
function trdUnitContent(ctx: WriterCtx, id: string, o: { sub: boolean; level: number }, nextPicture: () => number): string {
  if (id === TRD_FRONT_UNIT) return (o.sub ? headingPara(ctx, o.level, FRONT_BLOCK_TITLE, { noNumber: true }) : "") + frontXml(ctx, { banner: false });
  const found = ctx.doc.sections.find((x) => x.id === id)!;
  const s: DocSection = { ...found, blocks: found.blocks.map((b) => (b.type === "picture" ? { ...b, number: nextPicture() } : b)) };
  if (o.sub) return sectionXml(ctx, s, { headingLevel: o.level, headingText: sectionHeadingText(s, false), subLevel: o.level + 1, noNumber: true });
  return sectionXml(ctx, s, { headingLevel: o.level - 1, noHeading: true, subLevel: o.level });
}

/** Text a person wrote, one paragraph per line, exactly as written. */
function writtenParas(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => para(textRuns(l)))
    .join("");
}

/**
 * The TRD under the headings of the person's own template. Same walk as `assembleMapped` (which the gap assessment keeps using unchanged), with
 * the TRD's own rules: a heading with content gets the template's text kept or replaced as picked; a heading with none gets what the person wrote
 * under it, the template's own text if it has some, else "[To be completed.]" (an open item). Content with no heading is left out unless it was
 * added back, and then it goes under "Additional content".
 */
function assembleTrd(ctx: WriterCtx, items: Item[], outline: OutlineHeading[], trd: TrdRenderInput, pdf: boolean): TrdMappedResult {
  const doc = ctx.doc;
  const warnings: string[] = [];
  // What goes under which heading is decided in the engine (trd-heading-plan.ts), the same code the preview, HTML and open-item list use.
  const unitIds = [TRD_FRONT_UNIT, ...doc.sections.map((s) => s.id)];
  const regionOf = new Map<number, Item[]>();
  for (let i = 0; i < items.length; ) {
    const it = items[i]!;
    if (it.kind !== "heading") {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < items.length && items[j]!.kind !== "heading") j++;
    regionOf.set(it.headingIndex!, items.slice(i + 1, j));
    i = j;
  }
  const plan = trdHeadingPlan({
    headings: outline,
    mapping: trd.mapping,
    unitIds,
    headingTexts: trd.headingTexts,
    addedBack: trd.addedBack,
    ...(trd.unplaced ? { unplaced: trd.unplaced } : {}),
    // The template's own text is what the file holds under the heading (a PDF template has none to keep).
    keptText: (h) => !pdf && (regionOf.get(h.index) ?? []).some((r) => r.content),
  });
  const slots = new Map(plan.slots.map((s) => [s.heading.index, s]));
  const toComplete: string[] = [];
  let picture = 0;
  const nextPicture = () => ++picture;
  const out: string[] = [bannerPara(doc.banner)];

  for (let i = 0; i < items.length; ) {
    const it = items[i]!;
    if (it.kind !== "heading") {
      out.push(it.xml);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < items.length && items[j]!.kind !== "heading") j++;
    const region = items.slice(i + 1, j);
    const slot = slots.get(it.headingIndex!)!;
    const heading = slot.heading;
    const { ids, text, keptText } = slot;
    const regionXml = region.map((r) => r.xml).join("");
    out.push(it.xml);

    if (!ids.length) {
      out.push(regionXml);
      if (text) out.push(writtenParas(text));
      else if (!keptText) {
        out.push(para(textRuns(TRD_TO_COMPLETE_TEXT, { b: true, highlight: "yellow" })));
        toComplete.push(heading.number ? `${heading.number} ${heading.text}` : heading.text);
      }
    } else {
      if (slot.existing === "keep") out.push(regionXml);
      else {
        // The template's own text is replaced because the person picked that; section breaks stay so the page layout does not change.
        if (keptText) warnings.push(`The template's own text under "${heading.text}" was replaced by Cascade content, as chosen.`);
        for (const r of region) if (r.sectionBreak) out.push(keepSectionBreak(r.xml));
      }
      if (text) out.push(writtenParas(text));
      const single = ids.length === 1;
      for (const id of ids) out.push(trdUnitContent(ctx, id, { sub: !single, level: heading.level + 1 }, nextPicture));
    }
    i = j;
  }

  const titleOfUnit = (id: string) => doc.sections.find((s) => s.id === id)!.title;
  const omitted = plan.chosenOut.map(titleOfUnit);
  const notChosen = plan.undecided.map(titleOfUnit);
  if (plan.back.length) {
    out.push(headingPara(ctx, 1, TRD_ADDITIONAL_HEADING, { noNumber: true }));
    for (const id of plan.back) out.push(trdUnitContent(ctx, id, { sub: true, level: 2 }, nextPicture));
  }
  return { body: out.join(""), omitted, notChosen, warnings, toComplete };
}

function renderTrdMapped(input: RenderDocxInput, record: TemplateRecord, warnings: string[], pics: Pictures): { bytes: Uint8Array; omitted: string[]; notChosen: string[]; toComplete: string[] } {
  const { doc } = input;
  const t = input.template!;
  const trd = input.trd!;
  if (!trd.mapping.headings.length && !trd.addedBack?.length) throw new TemplateError("Match your template's headings first (on the Document page, choose \"Match your headings\"), then create the Word document.");
  const fin = finaliseInput(input, record);
  const what = "content";

  if (t.analysis.sourceFormat === "pdf") {
    const { dp, ctx, sectPr, numbering } = createBuiltin(doc);
    ctx.figureImages = pics;
    const items: Item[] = t.analysis.outline.map((h) => ({
      kind: "heading",
      xml: headingPara(ctx, h.level, h.number ? `${h.number} ${h.text}` : h.text, { noNumber: true }),
      headingIndex: h.index,
      content: false,
      sectionBreak: false,
    }));
    const r = assembleTrd(ctx, items, t.analysis.outline, trd, true);
    warnings.push(...r.warnings);
    const xml = documentOpen() + r.body + endMatter(ctx, r.omitted, what, r.notChosen) + sectPr + DOCUMENT_CLOSE;
    assertBanner(xml, doc.banner);
    dp.setMainXml(xml);
    finalisePackage(dp, ctx, fin, numbering);
    return { bytes: dp.commit(), omitted: r.omitted, notChosen: r.notChosen, toComplete: r.toComplete };
  }

  const { dp, split, ctx, numbering, styles } = openTemplate(doc, t.bytes);
  ctx.figureImages = pics;
  const { items, outline } = classifyBody(split, styles, parseNumbering(numbering));
  const r = assembleTrd(ctx, itemsOf(items), outline, trd, false);
  warnings.push(...r.warnings);
  writeBody(dp, split, r.body + endMatter(ctx, r.omitted, what, r.notChosen), doc.banner);
  finalisePackage(dp, ctx, fin, numbering);
  return { bytes: dp.commit(), omitted: r.omitted, notChosen: r.notChosen, toComplete: r.toComplete };
}

function renderMapped(input: RenderDocxInput, record: TemplateRecord, warnings: string[], pics: Pictures): { bytes: Uint8Array; omitted: string[]; notChosen: string[]; toComplete?: string[] } {
  if (input.trd) return renderTrdMapped(input, record, warnings, pics);
  const { doc } = input;
  const t = input.template!;
  if (!t.mapping) throw new TemplateError("Choose how the tool content maps to the template's headings before creating the document.");
  checkMapping(t.analysis, t.mapping, doc);
  const fin = finaliseInput(input, record);

  if (t.analysis.sourceFormat === "pdf") {
    const { dp, ctx, sectPr, numbering } = createBuiltin(doc);
    ctx.figureImages = pics;
    const items: Item[] = t.analysis.outline.map((h) => ({
      kind: "heading",
      xml: headingPara(ctx, h.level, h.number ? `${h.number} ${h.text}` : h.text, { noNumber: true }),
      headingIndex: h.index,
      content: false,
      sectionBreak: false,
    }));
    const r = assembleMapped(ctx, items, t.analysis.outline, t.mapping, true, input.unplaced);
    warnings.push(...r.warnings);
    const xml = documentOpen() + r.body + endMatter(ctx, r.omitted, "tool content", r.notChosen) + sectPr + DOCUMENT_CLOSE;
    assertBanner(xml, doc.banner);
    dp.setMainXml(xml);
    finalisePackage(dp, ctx, fin, numbering);
    return { bytes: dp.commit(), omitted: r.omitted, notChosen: r.notChosen };
  }

  const { dp, split, ctx, numbering, styles } = openTemplate(doc, t.bytes);
  ctx.figureImages = pics;
  const { items, outline } = classifyBody(split, styles, parseNumbering(numbering));
  const r = assembleMapped(ctx, itemsOf(items), outline, t.mapping, false, input.unplaced);
  warnings.push(...r.warnings);
  writeBody(dp, split, r.body + endMatter(ctx, r.omitted, "tool content", r.notChosen), doc.banner);
  finalisePackage(dp, ctx, fin, numbering);
  return { bytes: dp.commit(), omitted: r.omitted, notChosen: r.notChosen };
}

// ------------------------------------------------------------------ placeholder tags

/** A copy of the tag data with no prototype and no illegal XML characters, so a tag can only ever look up a plain value by name. */
function plainData(value: unknown): unknown {
  if (typeof value === "string") return cleanXmlText(value);
  if (Array.isArray(value)) return value.map(plainData);
  if (value && typeof value === "object") {
    const o: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value)) o[k] = plainData(v);
    return o;
  }
  return value === undefined || value === null ? NOT_AVAILABLE : String(value);
}

function renderTags(input: RenderDocxInput, record: TemplateRecord, warnings: string[], pics: Pictures): Uint8Array {
  const { doc } = input;
  const t = input.template!;
  const problems = inspectTags(t.bytes).errors;
  if (problems.length) throw new TemplateError(`The template has problems with its tags and cannot be filled in yet: ${problems.join(" ")}`);

  const opened = openTemplate(doc, t.bytes);
  const { ctx } = opened;
  ctx.figureImages = pics;
  if (!input.tagData) throw new TemplateError("Internal error: a tagged template needs the tag data.");
  const data = plainData(input.tagData) as Record<string, unknown>;
  // Raw tags are written on demand, so only the sections the template really uses are written.
  const lazy = (name: string, make: () => string) => {
    let cache: string | undefined;
    Object.defineProperty(data, name, { enumerable: true, get: () => (cache ??= make()) });
  };
  lazy("body", () => allSections(ctx));
  for (const s of doc.sections) lazy(sectionTagName(s.id), () => sectionXml(ctx, s, { headingLevel: 1 }));

  const filled = fillTemplate(t.bytes, data);
  const out = new Pkg();
  for (const name of Object.keys(filled.files)) {
    const f = filled.files[name]!;
    if (!f.dir) out.set(name, f.asUint8Array());
  }
  const dp = DocPackage.open(out);
  if (!dp.partOf(REL.styles)) dp.setPart("word/styles.xml", builtinStylesXml(), CT.styles, REL.styles);

  let pre = "";
  let post = "";
  if (!textOfXml(dp.mainXml()).includes(doc.banner)) {
    pre = bannerPara(doc.banner);
    warnings.push("The template has no {banner} tag, so the drafting-aid notice was inserted at the top of the document.");
  }
  if (pre || post) {
    const split = splitDocument(dp.mainXml());
    const xml = split.head + pre + split.children.map((c) => c.xml).join("") + post + (split.sectPr ?? "") + split.tail;
    dp.setMainXml(xml);
  }
  assertBanner(dp.mainXml(), doc.banner);
  parseXml(dp.mainXml(), "generated document");
  if (!t.analysis.tags?.found.length) warnings.push("The template contains no tags, so nothing from the tool was filled in apart from the banner.");
  for (const u of t.analysis.tags?.unknown ?? []) warnings.push(`The template has a tag that is not in the tag reference: {${u}}. It shows ${NOT_AVAILABLE}.`);
  finalisePackage(dp, ctx, finaliseInput(input, record), opened.numbering);
  return dp.commit();
}

// ------------------------------------------------------------------ entry point

function recordFor(input: RenderDocxInput): TemplateRecord {
  if (input.mode === "builtin") return { mode: "builtin", name: "Built-in default", version: BUILTIN_TEMPLATE_VERSION };
  const t = input.template;
  if (!t) throw new TemplateError("Choose a template from the library for this kind of Word document.");
  return { mode: input.mode, name: t.name, version: t.version, sha256: t.sha256, ...(t.fileName ? { fileName: t.fileName } : {}) };
}

type Pictures = Map<string, Uint8Array>;

/** How many figure pages are drawn at the same time. */
const FIGURE_CONCURRENCY = 3;

/**
 * Draws every figure page of the document as a PNG before writing starts (the writers are synchronous). A page that cannot be drawn
 * leaves its figure as text, and the reason is returned as a warning; the export itself never fails because of a picture.
 *
 * Renderer choice (see FigureRasteriser): the browser draws the SVG through the native canvas, so the web bundle gains nothing;
 * a WASM SVG renderer (resvg) would add about 2.5 MB plus a bundled font, because it has no system fonts. Node uses @napi-rs/canvas.
 */
async function drawFigures(input: RenderDocxInput, warnings: string[]): Promise<Pictures> {
  const pics: Pictures = new Map();
  const figures = input.doc.sections.flatMap((s) => s.blocks.flatMap((b) => (b.type === "figure" ? [b] : [])));
  if (!figures.length) return pics;
  if (!input.rasteriser) {
    warnings.push("The flow figures are written as a caption and a text description, because no picture renderer was available.");
    return pics;
  }
  const rasteriser = input.rasteriser;
  // A few pages at a time: the browser decodes and encodes each one off the main thread, so they overlap. Results are
  // kept in figure order, and the warnings come out in figure order too, so the same document gives the same result.
  const results: ({ made: Uint8Array[] } | { error: string })[] = new Array(figures.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < figures.length; i = next++) {
      try {
        const made: Uint8Array[] = [];
        for (const pg of figures[i]!.pages) made.push(await rasteriser({ svg: pg.svg, widthPt: pg.width, heightPt: pg.height }, FIGURE_DPI));
        results[i] = { made };
      } catch (e) {
        results[i] = { error: e instanceof Error ? e.message : "unknown reason" };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(FIGURE_CONCURRENCY, figures.length) }, worker));
  figures.forEach((f, i) => {
    const r = results[i]!;
    if ("made" in r) r.made.forEach((png, p) => pics.set(figureKey(f.number, p), png));
    else warnings.push(`Figure ${f.number} could not be drawn as a picture (${r.error}); it is written as a caption and a text description.`);
  });
  return pics;
}

/**
 * "A template's headings" keeps the template's own cover, headers and kept text, so a {title}, {program} or site tag a person typed there is
 * filled like in the other modes (ease-of-use pass 3, row 13). Only the plain text tags are filled (the ones whose value is one piece of
 * text). If the result holds any other tag, or braces that do not parse, nothing is filled and a warning says so: text must never be
 * damaged, and a loop tag has no meaning outside a tagged template.
 */
function fillPlainTags(bytes: Uint8Array, input: RenderDocxInput, warnings: string[]): Uint8Array {
  if (!input.tagData || input.template?.analysis.sourceFormat === "pdf") return bytes;
  const data = plainData(input.tagData) as Record<string, unknown>;
  const plain = new Set(Object.keys(data).filter((k) => typeof data[k] === "string"));
  let seen: { errors: string[]; found: string[] };
  try {
    seen = inspectTags(bytes);
  } catch {
    return bytes;
  }
  if (seen.found.length === 0) return bytes;
  if (seen.errors.length || seen.found.some((f) => !plain.has(f))) {
    warnings.push("The template has tags such as {title} that were left as typed: this kind of Word document only fills plain text tags, and the template also has tags it cannot fill here.");
    return bytes;
  }
  const only: Record<string, unknown> = Object.create(null);
  for (const k of seen.found) only[k] = data[k];
  const filled = fillTemplate(bytes, only);
  // Written again through the package writer so the parts keep the order Word expects ([Content_Types].xml first).
  const out = new Pkg();
  for (const name of Object.keys(filled.files)) {
    const f = filled.files[name]!;
    if (!f.dir) out.set(name, f.asUint8Array());
  }
  return DocPackage.open(out).commit();
}

/** Creates the Word document. The drafting-aid notice is in every result; the tool never decides a filing category. */
export async function renderDocx(input: RenderDocxInput): Promise<RenderDocxResult> {
  const record = recordFor(input);
  const warnings: string[] = [];
  const t = input.template;
  if (input.mode !== "builtin" && t) {
    if (t.analysis.sourceFormat === "pdf" && input.mode !== "mapped") {
      throw new TemplateError("A PDF template can only be used with \"A template's headings\". Choose that, or upload a Word version of the template.");
    }
    if (!t.analysis.usableModes.includes(input.mode)) throw new TemplateError(`This template cannot be used for the chosen kind of Word document (${input.mode.replace("_", " ")}).`);
  }
  let bytes: Uint8Array;
  let omittedBlocks: string[] = [];
  let notChosenBlocks: string[] = [];
  let toComplete: string[] = [];
  const pics = await drawFigures(input, warnings);
  switch (input.mode) {
    case "builtin":
      bytes = renderBuiltin(input, record, pics);
      break;
    case "their_look":
      bytes = renderTheirLook(input, record, t!.bytes, pics);
      break;
    case "mapped": {
      const r = renderMapped(input, record, warnings, pics);
      bytes = fillPlainTags(r.bytes, input, warnings);
      omittedBlocks = r.omitted;
      notChosenBlocks = r.notChosen;
      toComplete = r.toComplete ?? [];
      break;
    }
    case "tags":
      bytes = renderTags(input, record, warnings, pics);
      break;
    default:
      throw new TemplateError("Unknown kind of Word document.");
  }
  if (t) for (const w of t.analysis.warnings) if (!warnings.includes(w)) warnings.push(w);
  return { bytes, templateRecord: record, warnings, omittedBlocks, notChosenBlocks, toComplete };
}

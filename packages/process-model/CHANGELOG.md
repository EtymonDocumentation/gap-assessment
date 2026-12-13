# Changelog

All notable changes to `@gap/process-model`. Versions follow semver; see README.md for what counts as breaking.

## 1.25.0

Project schema 1.39.0 (was 1.38.0), catalog and questions unchanged. Additive: the excipient assessment can be exported and imported on its own.

### Added
- Migration 1.38.0 to 1.39.0 moves only the version. A single-document file with `docType: "excipient"` carries schema 1.39.0 or later; single-document files of 1.38.0 (gap, sampling, risk, TRD, batch record) and whole-project files still import.
- `export-formats.ts`: the one table of the 23 export formats (id, family, label, extension). The zod enum of the export record, the `ExportFormat` union, `FORMAT_LABEL`, `exportFamilyOf` and `isFamily` are read from it. The stored strings did not change.
- `doc-kinds.ts`: the one table of the document kinds (gap, TRD, sampling, batch record, risk, excipient, facility areas). `ReviewDoc`, `CompareDoc`, `DocFileType`, their lists, names and the words of the stage review's "Go to ..." links are read from it. The excipient assessment is now a stage review document (no item is made for it yet).

## 1.24.0

Project schema 1.38.0 (was 1.37.0), catalog and questions unchanged. Additive: a file that holds ONE document, and plain-words import errors.

### Added
- Migration 1.37.0 to 1.38.0 moves only the version. A single-document file (`fileKind: "document"`, written and read by the engine) carries schema 1.38.0 or later; old whole-project files still import.
- `ImportError.plainIssues`: the first problems of a file that fails its check, in the words a person sees. `plainProblem`, `isNewerSchemaVersion`, `NOT_A_PROJECT_FILE` and `NEWER_FILE` are exported.

### Changed
- `parseProject` messages are plain words ("This is not a Cascade project file", "This file comes from a newer version of Cascade. Update the site to open it"). `ImportError.issues` keeps the checker's own wording for logs and tests.

## 1.23.0

Project schema 1.37.0 (was 1.36.0), catalog and questions unchanged. Additive: the person's choice for content a template's headings have no place for.

### Added
- `TrdDocument.unplacedChoices` and `DocumentState.unplacedChoices`: per template id and per piece, "end", "nearest" or "out". Absent = nothing chosen yet.
- Migration 1.36.0 to 1.37.0 moves only the version.

## 1.22.0

Project schema 1.36.0 (was 1.35.0), catalog and questions unchanged. Additive: a split batch record may say at which step the hold ends (MBR format 1.4.0).

### Added
- `MbrSplit.holdEndStepId`: optional id of a Part 2 step. The hold-end entry sits right after it. Absent = the author has not said (nothing is chosen for them).
- The record schema checks that the step exists and is in a Part 2 section.
- Migration 1.35.0 to 1.36.0 moves only the version.

## 1.21.0

Project schema 1.35.0 (was 1.34.0), catalog and questions unchanged. Additive: what a TRD needs to come out under the headings of a person's own Word template (M15, job 2).

### Added
- `TrdDocument.headingTexts`: optional list of text the person wrote under a heading of their template, each { headingIndex, headingText, text, setAt, setBy }. Kept by the
  heading's index AND words, so a changed template can be matched again by its words.
- `TrdDocument.addedBack`: optional list of stable TRD unit ids the person added at the end of the Word file (under "Additional content") although the template has no heading for them.
- `trdHeadingTextSchema`, `TrdHeadingText`.
- Migration 1.34.0 to 1.35.0 moves only the version.
- The template file (`.gap-template.json`, formatVersion 1) gains an optional `trdMapping` (the TRD's match of the template's headings). It is additive, so the file format stays at 1.

## 1.20.0

Project schema 1.34.0 (was 1.33.0), catalog and questions unchanged. Additive: a TRD may remember which Word template it comes out in (M15).

### Added
- `TrdDocument.templateChoice`: optional { kind, templateId?, templateName?, templateVersion?, chosenAt, chosenBy }. `kind` is one of the four Word kinds (`builtin`,
  `their_look`, `mapped`, `tags`) or `later` ("decide later"; the choice stays visible as open). A TRD without it has not recorded a choice and behaves as before.
- `TRD_TEMPLATE_KINDS`, `TrdTemplateChoice`, `trdTemplateChoiceSchema`.
- Migration 1.33.0 to 1.34.0 moves only the version.

## 1.19.0

Project schema 1.33.0 (was 1.32.0), catalog and questions unchanged. Additive: a project may carry optional facility areas for the interview maps (M14).

### Added
- Project.facility: optional { su?, ru? }, each with reas (FacilityArea: id `AR-01` and up, never reused and unique across both units; the user's name; an optional
  stated grade; an optional parent area of the same unit; the process steps done there, one step may be in several areas; `fromExample`; note). The schema refuses a
  cycle in the parent chain, a parent from another unit and the same step twice in one area.
- `FACILITY_UNITS`, `FACILITY_GRADES`, labels, `facilityAreas` and `facilityUnitOf`.
- Migration 1.32.0 to 1.33.0 moves only the version. A project without `facility` has no areas and behaves as before.
## 1.18.0

Project schema 1.32.0 (was 1.31.0), MBR format 1.3.0 (was 1.2.0), catalog and questions unchanged. Additive: a batch record may carry an optional `Excipients used` table.

### Added
- `MbrRecord.excipients`: optional rows (`mbrExcipientUsedSchema`, `MbrExcipientUsed`). Each row keeps its own copy of the excipient name, grade statement and specification reference, and where it came from
  (assessment id, line id, the line's `updatedAt` at copy time). Row ids are `EU-001` and up and are never reused. A record with no table prints nothing.
- `GRADE_STANDARD_LABEL`: the words for the grade standards of an excipient line (the same words as `content/excipient/wording.yaml`).
- Migration 1.31.0 to 1.32.0 moves only the version.

## 1.17.0

Project schema 1.31.0 (was 1.30.0), catalog and questions unchanged. Additive: the project gains `excipients`, and an export record may carry `documentId`.

### Added
- `Project.excipients` (`assessments`): excipient assessments (format 1.0.0). Types `ExcipientAssessment`, `ExcipientLine`, `ExcipientSpecRow`, `ExcipientSpecSide`, `ExcipientLinks`;
  the fact list `EXCIPIENT_FACTS` (each fact of a line is an ordinary `Entry`, once per site where it can differ), `excipientFactPath`, `parseExcipientPath`,
  and the schemas `excipientAssessmentSchema` / `excipientStateSchema`. `getEntry`, `resolveEntry` (same as the sending site) and `removeSource` reach the facts.
- `DocumentExport.documentId`: the technical requirements document, plan, record or part an export was of, so "Changed since previous download" compares like with like.
- Migration 1.30.0 to 1.31.0 adds an empty `excipients` part; export records keep no `documentId`.
## 1.16.0

Project schema 1.30.0 (was 1.29.0), catalog and questions unchanged. Additive: the project gains `versionHistory`.

### Added
- `Project.versionHistory` (`entries`, `reviews`, optional `removed`): saved versions of the project (compressed copies) and the stage reviews. Types: `VersionHistory`,
  `VersionEntry`, `VersionRemoval`, `VersionKind`, `StageReview`, `ReviewItem`, `ReviewDoc`.
- Migration 1.29.0 to 1.30.0 adds an empty history. It cannot compress (it is synchronous), so the first version (v1) is made by the project store when the project is opened.

## 1.13.0

Project schema 1.22.0 (unchanged), catalog 1.9.0 (unchanged), questions 1.8.0 (unchanged). Additive: the step-blocks library file (not the project) gains one optional field.

### Added
- `MBR_SAMPLE_MOMENTS`, `MbrSampleMoment`, `mbrSampleSlotSchema`, `MbrSampleSlot`: a library block may list `sampleSlots` (a moment, a place in the block and a step text). The engine
  puts a sampling step at that place when the sampling plan has sample points of that moment, so a sample is taken where it is due and not in one table step after the work.
- Library file 1.2.0 (content/mbr/blocks.yaml): new versions of the receipt and thaw, pooling, dilution, bioburden-reduction filtration, sterile filtration, filter integrity test,
  filling, plunger stopper placement, bulk packing, labelling, time-out-of-refrigeration, storage and shipment and sample-table blocks, and new blocks for in-line sterile filtration,
  the stopper placement set-up and the portion definition. The earlier versions stay in each block's history.
- Hold samples are taken at the end of the hold: the sample slots of the bioburden-reduction filtration block say "take the sample at the end of the hold, in the step that ends the hold"
  (no fixed hour), and the receipt and thaw block starts the ambient clock at the end of the thaw (the thaw has its own limit).
- TRD write-up library (content/trd-writeups/writeups.yaml): "Overall process parameters" is version 4 (a note: after PPQ the PAR of a hold or time limit is the most conservative, lowest, value
  achieved across the PPQ lots, not the full tested range) and "Receipt and storage, and thawing" is version 4 (the ambient time starts at the end of the thaw).

## 1.12.0

Project schema 1.22.0, catalog 1.9.0, questions 1.8.0. Additive in the type and the schema; the catalog changes are described below. Nothing was removed.

### Added
- `TRD_DRAWING_IDS`, `TrdDrawingId`: a library figure part may name a standard drawing (`drawing`), shown until the author attaches a picture.
- Catalog items (parameters, all with set point / NOR / PAR like any parameter): `ds_receipt_thaw.max_cold_hold`, `bbr_filtration.max_cold_hold`,
  `visual_inspection.max_time_out_of_refrigeration`, `storage_shipping.max_total_time_out_of_refrigeration`. New target-side questions
  `rt.cold_hold`, `bbr.cold_hold`, `vi.time_out`, `ss.total_tor` bind them.
- Shipper options `dry_ice_shipper` and `dry_vapour_shipper` (the dry-vapour liquid-nitrogen shipper).
- Demo answers may be not applicable (`notApplicable` with a justification).
- Migration 1.21.0 -> 1.22.0: version only.

### Changed
- The label of `aseptic_filling.max_interventions` is "Interventions". The shipper option `dry_shipper_frozen` is kept for projects that chose it,
  and now reads "Dry-vapour or dry-ice shipper (type not specified)". Labels with "100%" read "100 %". No item key was renamed or removed.

## 1.11.0

Project schema 1.21.0. The TRD export is two documents: the short standard TRD (`trd-docx`, `trd-html`) and the evidence record (`trd-evidence-docx`, `trd-evidence-html`). Additive: nothing was removed.

### Added
- Export formats `trd-evidence-docx` and `trd-evidence-html`.
- `printableUnit` (the unit "count" is never printed); `formatRange` writes "-80 to -65 °C" when an end is negative.
- Catalog 1.8.0: prefilled syringe and cartridge container formats (options only), the PUPSIT label "Pre-use, post-sterilization integrity test (PUPSIT)".
- Migration 1.20.0 -> 1.21.0: version only.

## 1.10.0

TRD format 1.2.0, write-up library format 1.1.0 (project schema 1.20.0). Additive: nothing was removed, and a TRD without pictures, rows or a moved write-up is unchanged.

### Added
- Pictures in figures: `trdImageSchema` (PNG or JPEG, base64, at most 2 MB), `TRD_IMAGE_MAX_BYTES`, `TRD_IMAGES_MAX_TOTAL_BYTES` (10 MB per TRD), `TRD_IMAGE_TYPES`,
  and `readTrdImage`, `sniffTrdImage`, `trdImageSize`, `trdImageMeta`, `trdImageUrl`, `bytesToBase64`, `base64ToBytes`, `TrdImageError`, `TRD_IMAGE_LIMIT_TEXT`.
  A TRD part has an optional `image`; a figure part (library and TRD) has an optional `caption` and `alt`.
- `placementEdited` on a TRD write-up: the author moved it, so "Update from library" keeps its place.
- Table parts keep `rows` that the author typed (the field existed; the TRD editor now writes it).
- The label of the figure part kind is "Figure" (was "Figure placeholder").
- Migration 1.19.0 -> 1.20.0: version only.

## 1.9.0

TRD format 1.1.0, write-up library format 1.0.0 (project schema 1.19.0). Additive: nothing was removed, and a TRD without `writeups` is unchanged.

### Added
- TRD write-ups (`trdDocument.writeups`, WU-nn): a process description per TRD step and the TRD-level prose sections, kept as ordered parts
  with optional (switched-off) parts, blanks written `{{key|Label}}`, values typed for a blank, and the library entry and version each was
  copied from. Library schemas: `trdLibraryWriteupSchema`, `trdLibraryFileSchema`.
- Migration 1.18.0 -> 1.19.0: version only.

## 1.8.0

MBR format 1.0.0 (project schema 1.18.0). Additive: nothing was removed, and a project without `mbr` migrates to an empty one.

### Added
- Master batch records (`project.mbr.records`, MBR-nnn): sections per unit operation, blocks with computed step numbers, parameter rows
  (TRD value copied with its source, MBR value, a never-preselected choice, optional reason and study-point marker), two-level time
  limits, sample rows from the sampling plan and "to be completed by the CMO" labels.
- The step-blocks library shapes (`mbrLibraryBlockSchema`, versioned with history), MBR_CHOICES, MBR_CHOICE_LABEL, MBR_FORMAT_VERSION.
- Export formats "mbr-docx" and "mbr-html" in the document export record.
- Migration 1.17.0 -> 1.18.0: adds an empty `mbr`.

## 1.7.0

Sampling plan format 1.4.0 (project schema 1.17.0). Additive: nothing was removed, and a plan without the new fields is still valid and loads unchanged.

### Added
- Optional flow-figure data on a sampling plan (M10): steps gain `figureText`, `durationHours` and `subProcess`; the plan gains
  `holds` (HD-nn), `timeTargets` (TT-nn), `subProcesses` (SB-nn) and `timeZero`; a point gains `takenAtHour` and `flow.holdId`.
  Nothing is required or defaulted; missing hours are a normal state. Only reference integrity is checked (an id must exist).
- planHoldSchema, planTimeTargetSchema, planSubProcessSchema, planTimeZeroSchema, TIME_EDGES, TIME_COMPARATORS.
- Migration 1.16.0 -> 1.17.0: only the version moves.

## 1.6.0

Sampling plan format 1.3.0 (project schema 1.16.0). Additive: nothing was removed, and a party without the new fields is still valid.

### Added
- `planPartySchema` gains two optional fields: `department` (free text, for a team member's unit) and `memoLine` ("from", "to" or
  "cc"). Neither is required, defaulted or validated; they exist so a Word template can fill the From / To / Cc lines of a memorandum.
- MEMO_LINES, MemoLine and MEMO_LINE_LABEL.
- Migration 1.15.0 -> 1.16.0: only the version moves (the new fields are absent from every stored party).

## 1.5.0

TRD format 1.0.0 (project schema 1.15.0). Additive: nothing was removed, and a project without `trd` migrates to an empty one.

### Added
- `project.trd.documents` (trdStateSchema): editable technical requirements documents (TRD-001 ...). Each field keeps the value
  as it came in (`pulled`, the seed field) apart from the user's `override`; items carry optional set point, NOR and PAR with
  source citations; steps carry the user's description. Origin: project, seed import or blank.
- TRD_FORMAT_VERSION, TRD_BASIS_LOADOUTS and TRD_SOURCE_DOC_TYPES (suggestions only; the source document type stays free text).
- Export formats `trd-docx` and `trd-html`.
- Migration 1.14.0 -> 1.15.0: adds `trd: { documents: [] }`.

## 1.4.0

Risk assessment format 1.0.0 (project schema 1.14.0). Additive: nothing was removed, and a project without `risk` migrates to an
empty one.

### Added
- `project.risk.assessments` (riskStateSchema): ICH Q9(R1) risk assessments, one method each (FMEA, matrix, user-defined,
  qualitative), with items (RA-001 ...), actions (AC-001 ...), the assessment's own process steps and optional approvals.
- Method configs (`riskConfigSchema`), saved-method snapshot (`riskMethodSnapshotSchema`), load-out and failure-mode catalog
  schemas, RISK_FORMAT_VERSION, RISK_METHODS, RISK_COMBINES, RISK_ACTION_STATUSES.
- Export formats `risk-assessment-docx` and `risk-assessment-html`.
- Migration 1.13.0 -> 1.14.0: adds `risk: { assessments: [] }`.

## 1.3.0

Sampling plan format 1.2.0 (project schema 1.13.0). The plan gets its own process steps and a point can be placed on one of
them. Additive in meaning (a minor bump): nothing was removed, and a plan without steps is still a valid plan.

### Added
- `plan.steps` (planStepSchema): the plan's own process steps, in process order, each with an id (ST-01 ...), an optional catalog
  unit-operation key, a label and optional notes. Separate from the gap assessment's Scope: the plan starts as a one-time copy and
  then neither side changes the other.
- `point.flow` (pointFlowSchema): the step a point sits on and an optional position (before / during / after, FLOW_POSITIONS). No
  `flow` means "Not on the diagram", which is a normal state. A point whose flow names a step that is not in the plan is refused.
- UNIT_OP_CUSTOM_STEP ("custom_step"): the `unitOp` of a point that sits on a custom step, so code that reads `unitOp` keeps working.
- Migration 1.12.0 -> 1.13.0: steps are built from the unit operations the plan's points already use, in process order; each such
  point is placed on its step with the position NOT set (never guessed); the conversion is written to the change log.
- STEP_ORDER_AT_1130: the process order and labels the migration used (frozen; the migration cannot read the catalog).

## 1.2.0

Sampling plan format 1.1.0 (project schema 1.12.0). A sampling point's `category` is replaced by `type` (a minor bump because
the sampling shapes are new in 1.1.0 and the migration converts stored data).

### Added
- Study types (SAMPLING_TYPES, REPORT_ONLY_TYPES, reportOnlyAllowed(type), categoryToType()), responsible party, type-specific
  detail groups (typeDetailSchema), reporting instructions fields (reportingSchema), agency requests (agencyRequestSchema),
  custom subsections (customSubsectionSchema, subsectionBlockSchema, subsectionLibraryItemSchema) and plan parties.
- Optional mixing study design (mixingDesignSchema: free approach label, runs, range support with kind PAR / NOR / other / unset) and design load-outs (designLoadoutsSchema). Nothing in it is required or checked.
- Export history kinds sampling-cmo-instructions-docx and sampling-cmo-instructions-html.
- Migration 1.11.0 -> 1.12.0: category becomes type; "routine in-process / release" becomes no type (written to the change log);
  plans gain empty parties, agencyRequests and subsections.

### Removed
- samplingPointSchema no longer has category / categoryLabel (SAMPLING_CATEGORIES and REPORT_ONLY_CATEGORIES stay for readers of old files).

## 1.1.0

PPQ sampling plans. Additive: nothing was removed or re-meant.

### Added
- The sampling plan data shapes (src/sampling.ts): samplingPlanSchema, samplingPointSchema, samplingBatchSchema,
  samplingStateSchema, companyTableSnapshotSchema, samplingInputsSchema, atchResultSchema and their types, the option
  lists (SAMPLING_METHODS, SAMPLING_CATEGORIES, TIMING_OPTIONS, ...) and 
eportOnlyAllowed(). No field has a default: a
  missing input makes a point incomplete. "Report only" is refused by the schema for routine, release and enhanced PPQ points.
- Project schema 1.11.0: project.sampling.plans. Migration 1.10.0 -> 1.11.0 adds an empty list.
- Export history records may be of kind sampling-plan-docx or sampling-plan-html and ersions may carry stats and suggestions.

## 1.0.0

First stable version. The package was 0.1.0 and held the project types, schemas, entries, sources and units. It is now the shared
process model that other tools can build on.

### Added
- The unit-operation catalog: `catalogSchema`, `Catalog`, `loadCatalog()`, `catalogProblems()`, `CatalogError`, and the validated
  `catalog` object at `@gap/process-model/catalog`. The catalog data moved here from `content/catalog/catalog.yaml`
  (catalog version 1.7.0, unchanged: stage groups, unit operations with items and topics, field labels, option sets).
- The condition language of the catalog (`conditionSchema`, `Condition`, `optionSchema`, `conditionRefs()`), moved from the gap engine.
- The TRD seed format `gap-assessment.trd-seed` 1.0.0: `trdSeedSchema`, `parseTrdSeed()`, `TrdSeedError` and the field, item,
  unit operation and source schemas it is made of. The schema enforces the no-defaults rules.
- `PROCESS_MODEL_VERSION`.
- Export history records may be of kind `trd-seed-json`, `trd-outline-docx` or `trd-outline-html` and may carry `versions`
  (process model, catalog and seed format). This is additive: the project schema stays at 1.10.0, and an older build that meets
  such a record refuses the file instead of guessing.
- `README.md`, a `build` script (`dist/`, not committed), `exports`, `files` and `publishConfig` so the package can be published
  later. It stays `private: true`.
- Tests: the sources may import only `zod` and the package's own files; a snapshot of the public API (exported names and the
  shape of Entry, Source and the catalog); the version equals `package.json`.

### Changed
- Gap-assessment-only catalog data (validation activities and comparison categories) is no longer part of the catalog. It lives
  in `content/catalog/gap-overlay.yaml` (overlay version 1.0.0) and is merged with the catalog by the gap engine.

### Removed
- Nothing was removed from the public API of 0.1.0.

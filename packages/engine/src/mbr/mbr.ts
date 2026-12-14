/*
 * The editable master batch record. Every edit returns a new project and adds one change-log event with the old value kept (GMP: a
 * reviewer must be able to see what a batch record draft said before it was changed, and by whom).
 *
 * Rules these functions keep (see process-model mbr.ts for the shapes):
 *  - NO DEFAULTS. A parameter row's choice is never preselected; an absent choice reads "not decided". A TRD value that the site does not
 *    hold is shown as "value not held by the site" and is never filled in.
 *  - NOTHING BLOCKS. Comparisons and open items are information. No function here refuses an edit because of a comparison.
 *  - The TRD value and the sampling plan stay the records of truth. A row keeps a copy; a changed source shows a notice and an Update
 *    button, and only that click (one logged edit) changes the copy.
 *  - Step numbers are computed from the order (numberSteps); a cross-reference is the id of a step inside the step text.
 */

export { MbrError } from "./core";
export type { IdIssuer } from "./core";
export { sampleMomentKey } from "./sample-moments";
export { splitIndex, sectionsOfPart, mbrHoldSuggestions, partTwoSteps, holdEntryInfo } from "./split-state";
export type { MbrPart, MbrHoldSuggestion, HoldEntry, HoldEntryInfo } from "./split-state";
export { numberSteps, sectionNumber, REMOVED_STEP, renderStepText, stepRefsIn, stepRefToken, stepNumberText, brokenReferences, addMbrStep, updateMbrStep, moveMbrStep, removeMbrStep } from "./steps";
export { sampleMomentOf, sampleFieldsOf, sampleDiff, candidateSamplePoints, sampleIdsTakenAt, placeSampleSteps, unplacedSamples, addSampleRows, removeSampleRow, updateSampleRowFromPlan, sampleNotices, planPointsNotInRecord, sampleHomeBlock, addPlanPointToSection } from "./samples-plan-sync";
export type { SampleFields, SampleNotice, PlanPointNotInRecord } from "./samples-plan-sync";
export { instantiateBlock, proposeBlocks, addBlockFromLibrary, addCustomBlock, updateBlock, moveBlock, removeBlock, updateBlockFromLibrary, libraryDifference } from "./blocks";
export type { BlockContext, BlockProposal, BlockPatch } from "./blocks";
export { createMbr, updateMbr, setIncludeAnyway, deleteMbr } from "./record";
export type { NewSectionSpec, NewMbrInput, MbrPatch } from "./record";
export { addSection, updateSection, moveSection, removeSection } from "./sections";
export { splitMbr, mergeMbr, updateSplit } from "./split-holds";
export type { SplitPatch } from "./split-holds";
export { addParamRow, setParam, removeParamRow, liveTrdValue, trdNotices, updateRowFromTrd } from "./params-trd-sync";
export type { TrdRowRef, ParamPatch, TrdNotice } from "./params-trd-sync";
export { addTimeLimit, setTimeLimit, removeTimeLimit, addTarget, updateTarget, removeTarget } from "./time-limits";
export type { TargetInput } from "./time-limits";
export { requirementField, trdRequirementsWithoutStep, addBlockForRequirement, mbrOpenItems } from "./open-items";
export type { TrdRequirement, MbrOpenItem } from "./open-items";

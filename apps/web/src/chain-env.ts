import { content } from "@gap/content";
import type { ChainEnv } from "@gap/engine";
import { effectiveSuggestions } from "./expected-studies-store";
import { stageOf } from "./routes";

/**
 * What the chain and the open-item counts (rules in @gap/engine) need from this app: the catalog, the expected list with the account's
 * changes applied, and the route table's stage lookup. One place builds it, so every screen counts and names stages the same way.
 */
export const chainEnv = (): ChainEnv => ({ content, suggestions: effectiveSuggestions(), stageOf });

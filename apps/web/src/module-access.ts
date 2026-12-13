import type { ModuleId } from "@gap/process-model";
import { SERVER_MODE } from "./server/mode";
import { useSession } from "./server/session-store";

/**
 * Is a module available to this account? Always on in the static demo. On the server it needs the module's key on the account's plan;
 * the menu entries and links are hidden without it, and the server refuses the data calls too (routes/util.ts requireModule).
 * Use this in components; `moduleAllowedNow` is for store code that has no render to follow.
 */
export function useModuleAllowed(id: ModuleId): boolean {
  const modules = useSession((s) => s.user?.plan.modules);
  return !SERVER_MODE || !!modules?.includes(id);
}

/** The same answer read once, outside a component (a store action). */
export function moduleAllowedNow(id: ModuleId): boolean {
  return !SERVER_MODE || !!useSession.getState().user?.plan.modules.includes(id);
}

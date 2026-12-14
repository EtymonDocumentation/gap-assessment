/// <reference types="node" />
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { ModuleId } from "@gap/process-model";
import { z } from "zod";
import { HttpError, sendJson, sendNoContent, type Ctx, type Route } from "../http";
import { MAX_LIBRARY_BODY_BYTES, MAX_LIBRARY_ITEMS, requireRoomForItem } from "../limits";
import { isId } from "../names";
import type { Store } from "../store";
import { assertNotChanged, baseUpdatedAtSchema, idParam, notFound, parseBody, requireModule, userPath } from "./util";

/**
 * Route factories for the per-account libraries (saved write-ups, blocks, excipients, risk methods, sampling tables, subsections,
 * saved answer sets). Each library is a folder of one JSON file per item in the account's own folder, behind the same guards: signed in
 * (auth), storage open, the account's plan must include the module, one lock per account and library, a cap on the number of items,
 * delete moves the file to the trash and writes an audit line. Before this file each library repeated those ~100 lines; a new library
 * is now a config object.
 *
 * Two families exist because they really differ in who makes the id and how a stale save is handled, not because of flags:
 *  - `readableIdLibraryRoutes`: the id is a readable one the library ships with ("wu_compounding"); PUT adds or replaces it.
 *  - `uuidLibraryRoutes`: the server hands out the id on POST; PUT refuses a save made from an out-of-date copy (CR-10).
 *
 * Deliberately NOT here: templates (binary files, versions), files/myfiles (uploads) and expected-studies (one document per account,
 * not a folder of items). Forcing them in would need a flag per difference, which is worse than their small duplication.
 */

/** The library folders the store knows how to move to the trash. */
type LibraryFolder = Parameters<Store["toTrash"]>[1];

interface BaseConfig {
  module: ModuleId;
  /** The folder name inside the account's folder, also the lock and trash name. */
  folder: LibraryFolder;
  /** The URL base, for example "/api/mbr-blocks". */
  path: string;
  /** The JSON key the list answer is under ("blocks"). */
  collectionKey: string;
  /** The JSON key the one item travels under in a request and answer ("block"). */
  itemKey: string;
  /** What one item is called in "That ... was not found." */
  noun: string;
  /** What many items are called in the "too many" refusal. */
  limitNoun: string;
  /** The audit name stem: "mbr-block" gives "mbr-block-save" / "-delete". */
  auditName: string;
  /** The audit field that holds the item id ("blockId"). */
  auditIdKey: string;
}

/** Everything the list route needs: which file names are items and how a file is read back (null = leave it out). */
function listRoute<T>(c: BaseConfig, isItemId: (name: string) => boolean, read: (raw: unknown) => T | null): Route {
  return {
    method: "GET",
    path: c.path,
    auth: true,
    storage: true,
    async handler(ctx) {
      requireModule(ctx, c.module);
      const { store } = ctx.app;
      const folder = userPath(ctx, c.folder);
      const items: T[] = [];
      for (const name of await store.list(folder)) {
        if (!name.endsWith(".json") || !isItemId(name.slice(0, -5))) continue;
        const item = read(await store.readJson<unknown>(join(folder, name), null).catch(() => null));
        if (item) items.push(item);
      }
      sendJson(ctx.res, 200, { [c.collectionKey]: items });
    },
  };
}

/**
 * The delete route. Everything is deletable, and nothing is lost: the file goes to the trash and the audit line is written. When the
 * library asks for a reason (`reasonMessage`), the request must carry one and it is kept in the audit line.
 */
function deleteRoute(c: BaseConfig, getId: (ctx: Ctx) => string, reasonMessage?: string): Route {
  const reasonSchema = reasonMessage ? z.object({ reason: z.string().trim().min(1, reasonMessage).max(500) }) : null;
  return {
    method: "DELETE",
    path: `${c.path}/:id`,
    auth: true,
    storage: true,
    async handler(ctx) {
      requireModule(ctx, c.module);
      const id = getId(ctx);
      const reason = reasonSchema ? parseBody(reasonSchema, await ctx.json(4096)).reason : undefined;
      const { store } = ctx.app;
      await store.withLock(`${c.folder}:${ctx.user.id}`, async () => {
        const file = userPath(ctx, c.folder, `${id}.json`);
        if (!(await store.exists(file))) throw notFound(c.noun);
        await store.toTrash(ctx.user.id, c.folder, file, `${id}.json`);
      });
      await store.audit(`${c.auditName}-delete`, { userId: ctx.user.id, [c.auditIdKey]: id, ...(reason === undefined ? {} : { reason }), ip: ctx.ip });
      sendNoContent(ctx.res);
    },
  };
}

// ------------------------------------------------------------------ readable ids (PUT adds or replaces)

export interface ReadableIdLibraryConfig<T extends { id: string }> extends BaseConfig {
  schema: z.ZodType<T>;
  /** Which ids are allowed. The id is the file name, so this is what keeps anything but safe characters out of a path. */
  idPattern: RegExp;
  invalidIdMessage: string;
  /** The 400 text when the id in the address and in the item differ. */
  mismatchMessage: string;
  /** Extra audit fields for a save (the excipient library records the version). */
  auditSave?: (item: T) => Record<string, unknown>;
  /** Set when removing needs a reason: the text shown when it is missing. The reason goes to the audit line. */
  reasonMessage?: string;
}

export function readableIdLibraryRoutes<T extends { id: string }>(c: ReadableIdLibraryConfig<T>): Route[] {
  const getId = (ctx: Ctx): string => {
    const v = ctx.params.id;
    if (typeof v !== "string" || !c.idPattern.test(v)) throw new HttpError(400, "invalid-id", c.invalidIdMessage);
    return v;
  };
  const bodySchema = z.object({ [c.itemKey]: c.schema });
  return [
    // A file that does not read back (an older or damaged copy) is left out rather than failing the whole list.
    listRoute<T>(c, (id) => c.idPattern.test(id), (raw) => {
      const ok = c.schema.safeParse(raw);
      return ok.success ? ok.data : null;
    }),

    {
      // Add or replace this account's copy. The web app makes the new version (and keeps the earlier content in the item's history); the
      // server stores what it is given after checking the shape.
      method: "PUT",
      path: `${c.path}/:id`,
      auth: true,
      storage: true,
      async handler(ctx) {
        requireModule(ctx, c.module);
        const id = getId(ctx);
        const item = parseBody(bodySchema, await ctx.json(MAX_LIBRARY_BODY_BYTES))[c.itemKey] as T;
        if (item.id !== id) throw new HttpError(400, "invalid", c.mismatchMessage);
        const { store } = ctx.app;
        await store.withLock(`${c.folder}:${ctx.user.id}`, async () => {
          await requireRoomForItem(ctx, c.folder, `${id}.json`, MAX_LIBRARY_ITEMS, c.limitNoun);
          await store.writeJson(userPath(ctx, c.folder, `${id}.json`), item);
        });
        await store.audit(`${c.auditName}-save`, { userId: ctx.user.id, [c.auditIdKey]: id, ...c.auditSave?.(item), ip: ctx.ip });
        sendJson(ctx.res, 200, { [c.itemKey]: item });
      },
    },

    deleteRoute(c, getId, c.reasonMessage),
  ];
}

// ------------------------------------------------------------------ server-made ids (POST creates, PUT guards against stale saves)

type Stored = Record<string, unknown>;

export interface UuidLibraryConfig extends BaseConfig {
  /** The item as the browser sends it. Unknown extra fields should be kept (passthrough) so a newer web app loses nothing. */
  schema: z.ZodType<Stored>;
}

export function uuidLibraryRoutes(c: UuidLibraryConfig): Route[] {
  // `baseUpdatedAt` is only read when an item is replaced (PUT): see assertNotChanged.
  const bodySchema = z.object({ [c.itemKey]: c.schema, baseUpdatedAt: baseUpdatedAtSchema });
  const readBody = async (ctx: Ctx): Promise<{ item: Stored; baseUpdatedAt: string | undefined }> => {
    const body = parseBody(bodySchema, await ctx.json(MAX_LIBRARY_BODY_BYTES));
    return { item: body[c.itemKey] as Stored, baseUpdatedAt: body.baseUpdatedAt as string | undefined };
  };
  return [
    listRoute<Stored>(c, isId, (raw) => (raw ? (raw as Stored) : null)),

    {
      method: "POST",
      path: c.path,
      auth: true,
      storage: true,
      async handler(ctx) {
        requireModule(ctx, c.module);
        const { item } = await readBody(ctx);
        const { store } = ctx.app;
        const id = await store.withLock(`${c.folder}:${ctx.user.id}`, async () => {
          await requireRoomForItem(ctx, c.folder, null, MAX_LIBRARY_ITEMS, c.limitNoun);
          // Keep the id the browser used when it is a valid, unused one; otherwise hand out a new one.
          const wanted = item.id;
          const chosen = isId(wanted) && !(await store.exists(userPath(ctx, c.folder, `${wanted}.json`))) ? wanted : randomUUID();
          await store.writeJson(userPath(ctx, c.folder, `${chosen}.json`), { ...item, id: chosen });
          return chosen;
        });
        await store.audit(`${c.auditName}-create`, { userId: ctx.user.id, [c.auditIdKey]: id, ip: ctx.ip });
        sendJson(ctx.res, 201, { id });
      },
    },

    {
      method: "PUT",
      path: `${c.path}/:id`,
      auth: true,
      storage: true,
      async handler(ctx) {
        requireModule(ctx, c.module);
        const id = idParam(ctx);
        const { item, baseUpdatedAt } = await readBody(ctx);
        const { store } = ctx.app;
        const saved = await store.update<Stored | null>(userPath(ctx, c.folder, `${id}.json`), null, (current) => {
          if (!current) throw notFound(c.noun);
          assertNotChanged(current, baseUpdatedAt, c.noun);
          return { ...item, id };
        });
        await store.audit(`${c.auditName}-update`, { userId: ctx.user.id, [c.auditIdKey]: id, ip: ctx.ip });
        sendJson(ctx.res, 200, { [c.itemKey]: saved });
      },
    },

    deleteRoute(c, (ctx) => idParam(ctx)),
  ];
}

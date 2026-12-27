import AsyncStorage from "@react-native-async-storage/async-storage";

import { CustodyEventInput, listRegistryTrees, recordCustodyEvent, RegistryTree } from "../api/client";
import { isNetworkError } from "./queue";
import { loadSession } from "./session";

/** A record made without network: kept with its real time, sent once when the network is back. */
export interface QueuedFelling extends CustodyEventInput {
  client_key: string;
  happened_at: string;
  user_id: number | null;
  /** Why the server refused it; kept on the phone until the agent has read it. */
  refused?: string;
}

const KEY = "forestry:fellings";
const TREES = "forestry:felling-trees";

const listeners = new Set<() => void>();
let flushing: Promise<void> | null = null;

export function onFellingsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function currentUser(): Promise<number | null> {
  return (await loadSession())?.user.id ?? null;
}

let writing: Promise<unknown> = Promise.resolve();
function update(change: (rows: QueuedFelling[]) => QueuedFelling[]): Promise<void> {
  const next = writing.then(async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(change(await read<QueuedFelling[]>(KEY, []))));
    listeners.forEach((l) => l());
  });
  writing = next.catch(() => undefined);
  return next;
}

/** Records of the signed-in agent still on the phone. */
export async function loadFellings(): Promise<QueuedFelling[]> {
  const [rows, user] = await Promise.all([read<QueuedFelling[]>(KEY, []), currentUser()]);
  return rows.filter((r) => r.user_id === user);
}

export const removeFelling = (key: string) => update((rows) => rows.filter((r) => r.client_key !== key));

/** Sends what waits, in order; stops at the first network failure. */
export function flushFellings(): Promise<void> {
  flushing ??= (async () => {
    try {
      for (const { user_id: _user, refused, ...input } of await loadFellings()) {
        try {
          await recordCustodyEvent(input);
          await removeFelling(input.client_key);
        } catch (err) {
          if (isNetworkError(err)) return;
          const reason = err instanceof Error ? err.message : String(err);
          if (reason !== refused) {
            await update((rows) => rows.map((r) => (r.client_key === input.client_key ? { ...r, refused: reason } : r)));
          }
        }
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Records now, or keeps the record on the phone. Resolves to true when the server has it. */
export async function recordFelling(input: CustodyEventInput, offline: boolean): Promise<boolean> {
  const record: QueuedFelling = {
    ...input,
    client_key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
    happened_at: new Date().toISOString(),
    user_id: await currentUser(),
  };
  if (!offline && !(await loadFellings()).some((r) => !r.refused)) {
    try {
      const { user_id: _user, ...body } = record;
      await recordCustodyEvent(body);
      return true;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }
  await update((rows) => [...rows, record]);
  return false;
}

export type SavedTree = Pick<
  RegistryTree,
  "tree_code" | "species_scientific_name" | "measured_dbh_cm" | "marking_type" | "aac_label" | "felling_refusal"
>;

/** Keeps the trees not cut yet, with the answer to give before the cut when there is no network. */
export async function saveFellingTrees(): Promise<void> {
  const trees: SavedTree[] = (await listRegistryTrees("inventorie")).map((r) => ({
    tree_code: r.tree_code,
    species_scientific_name: r.species_scientific_name,
    measured_dbh_cm: r.measured_dbh_cm,
    marking_type: r.marking_type,
    aac_label: r.aac_label,
    felling_refusal: r.felling_refusal ?? null,
  }));
  await AsyncStorage.setItem(TREES, JSON.stringify({ user_id: await currentUser(), trees }));
}

export async function findFellingTree(code: string): Promise<SavedTree | null> {
  const saved = await read<{ user_id: number | null; trees: SavedTree[] } | null>(TREES, null);
  if (!saved || saved.user_id !== (await currentUser())) return null;
  return saved.trees.find((t) => t.tree_code.toUpperCase() === code.toUpperCase()) ?? null;
}

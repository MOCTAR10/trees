import AsyncStorage from "@react-native-async-storage/async-storage";

import { CustodyEventInput, listRegistryTrees, NearbyTree, recordCustodyEvent, RegistryTree } from "../api/client";
import { metresBetween } from "../utils/trees";
import { isNetworkError } from "./queue";
import { loadSession } from "./session";

/** A record made without network: kept with its real time, sent once when the network is back. */
export interface QueuedFelling extends CustodyEventInput {
  client_key: string;
  happened_at: string;
  user_id: number | null;
  /** Number painted on the tree, to show the record. */
  label?: string;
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
      for (const { user_id: _user, label: _label, refused, ...input } of await loadFellings()) {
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
export async function recordFelling(input: CustodyEventInput, offline: boolean, label?: string): Promise<boolean> {
  const record: QueuedFelling = {
    ...input,
    client_key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
    happened_at: new Date().toISOString(),
    user_id: await currentUser(),
    label,
  };
  if (!offline && !(await loadFellings()).some((r) => !r.refused)) {
    try {
      const { user_id: _user, label: _label, ...body } = record;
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
  "tree_code" | "painted_number" | "latitude" | "longitude" | "species_scientific_name" | "measured_dbh_cm" | "marking_type" | "aac_label" | "felling_refusal"
>;

/** Keeps the trees not cut yet, with the answer to give before the cut when there is no network. */
export async function saveFellingTrees(): Promise<void> {
  const trees: SavedTree[] = (await listRegistryTrees("inventorie")).map((r) => ({
    tree_code: r.tree_code,
    painted_number: r.painted_number ?? null,
    latitude: r.latitude,
    longitude: r.longitude,
    species_scientific_name: r.species_scientific_name,
    measured_dbh_cm: r.measured_dbh_cm,
    marking_type: r.marking_type,
    aac_label: r.aac_label,
    felling_refusal: r.felling_refusal ?? null,
  }));
  await AsyncStorage.setItem(TREES, JSON.stringify({ user_id: await currentUser(), trees }));
}

async function savedTrees(): Promise<SavedTree[] | null> {
  const saved = await read<{ user_id: number | null; trees: SavedTree[] } | null>(TREES, null);
  return saved && saved.user_id === (await currentUser()) ? saved.trees : null;
}

export async function findFellingTree(code: string): Promise<SavedTree | null> {
  return (await savedTrees())?.find((t) => t.tree_code === code) ?? null;
}

/** The same list as the server's, from the trees kept on the phone; null when none were kept. */
export async function savedTreesNear(
  here: { latitude: number; longitude: number } | null,
  number: string,
  limit = 20,
): Promise<NearbyTree[] | null> {
  const wanted = number.toUpperCase();
  const trees = (await savedTrees())
    ?.filter((r) => !wanted || (r.painted_number ?? r.tree_code).toUpperCase().startsWith(wanted))
    .map((r) => ({
      tree_code: r.tree_code,
      painted_number: r.painted_number ?? null,
      species_scientific_name: r.species_scientific_name,
      measured_dbh_cm: r.measured_dbh_cm,
      status: "inventorie" as const,
      aac_label: r.aac_label,
      distance_m:
        here && r.latitude != null && r.longitude != null
          ? metresBetween(here, { latitude: r.latitude, longitude: r.longitude })
          : null,
    }))
    .sort(
      (a, b) =>
        Number(b.painted_number?.toUpperCase() === wanted) - Number(a.painted_number?.toUpperCase() === wanted) ||
        (a.distance_m ?? Infinity) - (b.distance_m ?? Infinity) ||
        0,
    );
  return trees?.slice(0, limit) ?? null;
}

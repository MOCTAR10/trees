import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

import {
  CapturedImage,
  CaptureShot,
  processScanV1,
  processScanV2,
  TreeMeasurements,
  V1Report,
  V2Response,
} from "../api/client";

export interface QueuedV1Scan {
  kind: "v1";
  id: string;
  scan_id: string;
  created_at: string;
  latitude: number;
  longitude: number;
  ar_depth_m?: number;
  /** Field measurements (tape, caliper, height…) captured with the scan. */
  measurements?: TreeMeasurements;
  shots?: CaptureShot[];
  /** @deprecated legacy single-view shape, upgraded on flush. */
  images?: { trunk: CapturedImage; leaf: CapturedImage; habitat: CapturedImage };
}

export interface QueuedV2Scan {
  kind: "v2";
  id: string;
  scan_id: string | null;
  created_at: string;
  payload: {
    species_scientific_name: string;
    measured_dbh_cm: number;
    latitude: number;
    longitude: number;
    canopy_density_fcd?: number;
  };
}

export type QueuedScan = QueuedV1Scan | QueuedV2Scan;

const KEY = "forestry:queue";

const OUTBOX = `${FileSystem.documentDirectory}outbox/`;

async function persist(queue: QueuedScan[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(queue));
}

export async function loadQueue(): Promise<QueuedScan[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const rows = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(rows) ? (rows as QueuedScan[]) : [];
  } catch {
    return [];
  }
}

export async function enqueue(scan: QueuedScan): Promise<void> {
  const queue = await loadQueue();
  queue.push(scan);
  await persist(queue);
}

export async function removeQueued(id: string): Promise<void> {
  const queue = await loadQueue();
  await persist(queue.filter((s) => s.id !== id));
}

export async function clearQueue(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}

/**
 * Copy a captured photo to persistent storage so it survives cache eviction
 * (the camera writes JPEGs to the OS cache directory).
 */
export async function copyToOutbox(uri: string, name: string): Promise<CapturedImage> {
  try {
    await FileSystem.makeDirectoryAsync(OUTBOX, { intermediates: true });
  } catch {
    // directory already exists
  }
  const dest = `${OUTBOX}${Date.now()}_${name}`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return { uri: dest, name, type: "image/jpeg" };
}

/** Forgets a photo once sent; anything outside the outbox is left alone. */
export async function dropFromOutbox(uri: string): Promise<void> {
  if (!uri.startsWith(OUTBOX)) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

export function isNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    err instanceof TypeError ||
    /network request failed|failed to fetch|fetch failed|socket|connect|ECONN|délai dépassé|timed out|timeout|abort/i.test(
      msg,
    )
  );
}

export interface FlushHandlers {
  onV1Success: (entry: QueuedV1Scan, report: V1Report) => Promise<void>;
  onV2Success: (entry: QueuedV2Scan, report: V2Response) => Promise<void>;
}

function toShots(item: QueuedV1Scan): CaptureShot[] {
  if (item.shots?.length) return item.shots;
  const legacy = item.images;
  if (!legacy) return [];
  return [
    { image: legacy.trunk, organ: "bark" },
    { image: legacy.leaf, organ: "leaf" },
    { image: legacy.habitat, organ: "whole" },
  ];
}

/**
 * Attempt every queued item once. Successful items are removed from the queue.
 * A non-network failure keeps the item (retried on the next flush); an offline
 * error stops the loop to avoid burning attempts repeatedly.
 */
export async function flushQueue(
  handlers: FlushHandlers,
): Promise<{ synced: number; failed: number }> {
  const queue = await loadQueue();
  let synced = 0;
  for (const item of queue) {
    try {
      if (item.kind === "v1") {
        const report = await processScanV1({
          arDepthM: item.ar_depth_m,
          ...item.measurements,
          shots: toShots(item),
          latitude: item.latitude,
          longitude: item.longitude,
          scannedAt: item.created_at,
        });
        await handlers.onV1Success(item, report);
      } else {
        const v2 = await processScanV2(item.payload);
        await handlers.onV2Success(item, v2);
      }
      await removeQueued(item.id);
      synced += 1;
    } catch (err) {
      if (isNetworkError(err)) break;
    }
  }
  return { synced, failed: queue.length - synced };
}

/** A scan measuring this tree is still on the phone. */
export async function scanWaits(treeCode: string): Promise<boolean> {
  return (await loadQueue()).some(
    (item) =>
      item.kind === "v1" &&
      item.measurements?.treeCode === treeCode &&
      !!(item.measurements.circumferenceCm || item.measurements.caliperDbhCm || item.measurements.edgeRight != null),
  );
}

import type { RegistryStatus, TimberPosition } from "../api/client";
import { PROVINCE_RINGS } from "../data/gabonProvinces";
import type { ViewRegion } from "./mapMath";

export const PROVINCE_NAMES: Record<string, string> = {
  "GA-1": "Estuaire",
  "GA-2": "Haut-Ogooué",
  "GA-3": "Moyen-Ogooué",
  "GA-4": "Ngounié",
  "GA-5": "Nyanga",
  "GA-6": "Ogooué-Ivindo",
  "GA-7": "Ogooué-Lolo",
  "GA-8": "Ogooué-Maritime",
  "GA-9": "Woleu-Ntem",
};

export const STAGES: RegistryStatus[] = ["inventorie", "abattu", "transporte", "receptionne", "transforme"];
/** One colour per stage, apart from one another on every base map. */
export const STAGE_COLORS: Record<RegistryStatus, string> = {
  inventorie: "#6E8F3C",
  abattu: "#D9822B",
  transporte: "#2F74C0",
  receptionne: "#8A5BB8",
  transforme: "#1E4429",
};

/** Whether a flat outline (x, y, x, y…) holds a point. */
export function inRing(ring: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Province holding a point, from the outlines drawn on the map. */
export function provinceAt(latitude: number, longitude: number): string | null {
  const x = longitude * 1000;
  const y = latitude * 1000;
  for (const [code, ring] of Object.entries(PROVINCE_RINGS)) {
    if (inRing(ring, x, y)) return code;
  }
  return null;
}

/** The smallest view holding every point, never closer than `min` degrees. */
export function regionAround(points: { latitude: number; longitude: number }[], margin = 1.35, min = 0.006): ViewRegion {
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: Math.max(min, (north - south) * margin),
    longitudeDelta: Math.max(min, (east - west) * margin),
  };
}

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The points standing together: one placed far from the others does not widen the view. */
export function mainGroup<T extends { latitude: number; longitude: number }>(points: T[]): T[] {
  const lat = middle(points.map((p) => p.latitude));
  const lon = middle(points.map((p) => p.longitude));
  const away = (p: T) => Math.hypot(p.latitude - lat, p.longitude - lon);
  const reach = Math.max(0.01, middle(points.map(away)) * 4);
  return points.filter((p) => away(p) <= reach);
}

export function provinceRegion(code: string): ViewRegion {
  const ring = PROVINCE_RINGS[code] ?? [];
  return regionAround(Array.from({ length: ring.length / 2 }, (_, i) => ({ longitude: ring[2 * i] / 1000, latitude: ring[2 * i + 1] / 1000 })), 1.12);
}

export const stageCounts = (trees: TimberPosition[]) => STAGES.map((stage) => ({ stage, color: STAGE_COLORS[stage], n: trees.filter((tr) => tr.status === stage).length }));

/** Numbers first in their order, then the trees without one. */
export const byNumber = (a: TimberPosition, b: TimberPosition) =>
  (a.painted_number ?? "~").localeCompare(b.painted_number ?? "~", "fr", { numeric: true });

/** How many trees carry each value, the most frequent first. */
export function tally(values: (string | null | undefined)[]): { value: string; n: number }[] {
  const counts = new Map<string, number>();
  values.forEach((v) => v && counts.set(v, (counts.get(v) ?? 0) + 1));
  return [...counts].map(([value, n]) => ({ value, n })).sort((a, b) => b.n - a.n || a.value.localeCompare(b.value, "fr"));
}

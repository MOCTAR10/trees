interface Numbered {
  tree_code: string;
  painted_number?: string | null;
}

/** What people read on the trunk; the registry code only when no number was painted. */
export const treeLabel = (tree: Numbered): string => (tree.painted_number ? `n° ${tree.painted_number}` : tree.tree_code);

/** Metres between two points (haversine). */
export function metresBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(h)));
}

export const distanceLabel = (m: number): string => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

import type { GeoFeature, MapLayers } from "../../api/client";
import { Point, project } from "./geometry";

/** Sets of plots that can be laid on the map, in drawing order. */
export type PlotKind = "parks" | "concessions" | "units";
export const PLOT_KINDS: PlotKind[] = ["units", "concessions", "parks"];
export const PLOT_LAYERS = ["ufa", "aac", "logging_concessions", "protected_areas"];

export const PLOT_COLORS: Record<PlotKind, string> = { units: "#F0C64F", concessions: "#F3E3C3", parks: "#7FE0B4" };

export interface Plot {
  kind: PlotKind;
  layer: "ufa" | "aac" | "concession" | "park";
  id: number;
  name: string;
  holder?: string;
  title?: string;
  status?: string;
  rings: Point[][];
}

export interface CutBlock {
  name: string;
  status: string;
  year: number | null;
}

/** A management unit with its annual cut blocks, marked by one beacon. */
export interface Site {
  id: number;
  name: string;
  holder?: string;
  title?: string;
  at: Point;
  blocks: CutBlock[];
}

export interface PlotSet {
  plots: Plot[];
  sites: Site[];
}

export const NO_PLOTS: PlotSet = { plots: [], sites: [] };

function ringsOf(geometry: GeoFeature["geometry"]): Point[][] {
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates as number[][][]]
      : geometry.type === "MultiPolygon"
        ? (geometry.coordinates as number[][][][])
        : [];
  return polygons.flatMap((polygon) => polygon.map((ring) => ring.map(([lon, lat]) => project(lon, lat))));
}

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);

function middle(rings: Point[][]): Point {
  const points = rings[0];
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** Plots and beacons of the map, from the layers of `/api/map/layers`. */
export function plotsFrom(data: MapLayers | null | undefined): PlotSet {
  const read = (key: string, layer: Plot["layer"], kind: PlotKind, keep: (p: Record<string, unknown>) => boolean = () => true) =>
    (data?.layers?.[key]?.features ?? [])
      .filter((f) => keep(f.properties))
      .map(({ properties: p, geometry }) => ({
        raw: p,
        plot: {
          kind,
          layer,
          id: Number(p.id),
          name: text(p.name) ?? "–",
          holder: text(p.holder),
          title: text(p.title_ref),
          status: layer === "aac" ? text(p.subtitle) : undefined,
          rings: ringsOf(geometry),
        } as Plot,
      }))
      .filter(({ plot }) => plot.rings.length > 0);

  const parks = read("protected_areas", "park", "parks", (p) => p.subtitle === "Parc national");
  const concessions = read("logging_concessions", "concession", "concessions");
  const units = read("ufa", "ufa", "units");
  const blocks = read("aac", "aac", "units");

  const sites = new Map<number, Site>();
  for (const { plot } of units) sites.set(plot.id, { ...plot, at: middle(plot.rings), blocks: [] });
  for (const { plot, raw } of blocks) {
    const id = Number(raw.ufa_id ?? -plot.id);
    const site = sites.get(id) ?? { id, name: text(raw.ufa) ?? plot.name, holder: plot.holder, title: plot.title, at: middle(plot.rings), blocks: [] };
    site.blocks.push({ name: plot.name, status: plot.status ?? "", year: typeof raw.campaign_year === "number" ? raw.campaign_year : null });
    sites.set(id, site);
  }
  for (const site of sites.values()) site.blocks.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return { plots: [...parks, ...concessions, ...units, ...blocks].map(({ plot }) => plot), sites: [...sites.values()] };
}

/** Even–odd test over every ring, so holes stay out. */
export function inside(rings: Point[][], [x, y]: Point): boolean {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** Topmost shown plot under a point of the map (the last drawn wins). */
export function plotAt(plots: Plot[], shown: Record<PlotKind, boolean>, at: Point): Plot | null {
  for (let i = plots.length - 1; i >= 0; i -= 1) {
    const plot = plots[i];
    if (plot.layer !== "aac" && shown[plot.kind] && inside(plot.rings, at)) return plot;
  }
  return null;
}

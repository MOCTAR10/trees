import type { ProvinceSummary } from "../../api/client";
import { PROVINCE_RINGS } from "../../data/gabonProvinces";
import type { PlotKind, PlotSet } from "./plots";

export interface GabonMapProps {
  provinces: ProvinceSummary[];
  /** Figure drawn for each province code (height and tint). */
  values: Record<string, number>;
  /** Text under the province name, e.g. « 65 k ha · 2 titres ». */
  detail: (province: ProvinceSummary) => string;
  onOpen?: (code: string) => void;
  /** Province highlighted from outside (hovered in the list beside the map). */
  focus?: string | null;
  onFocus?: (code: string | null) => void;
  height: number;
  /** Management units, cut blocks, concessions and parks laid over the provinces. */
  plots?: PlotSet;
  shown?: Record<PlotKind, boolean>;
}

/** Centre of the country, used as the origin of the drawing plane. */
const LON0 = 11.6;
const LAT0 = -0.82;

export type Point = [number, number];

export function project(lon: number, lat: number): Point {
  return [lon - LON0, lat - LAT0];
}

export interface ProvinceShape {
  code: string;
  points: Point[];
  center: Point;
}

function centroid(points: Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  points.forEach(([x0, y0], i) => {
    const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  });
  return area ? [x / (3 * area), y / (3 * area)] : points[0];
}

export const PROVINCE_SHAPES: ProvinceShape[] = Object.entries(PROVINCE_RINGS).map(([code, flat]) => {
  const points: Point[] = [];
  for (let i = 0; i < flat.length; i += 2) points.push(project(flat[i] / 1000, flat[i + 1] / 1000));
  return { code, points, center: centroid(points) };
});

/** Each value as a share (0–1) of the largest one. */
export function sharesOf(values: Record<string, number>): Record<string, number> {
  const max = Math.max(0, ...Object.values(values));
  return Object.fromEntries(Object.entries(values).map(([code, v]) => [code, max > 0 ? Math.max(0, v) / max : 0]));
}

function mix(a: string, b: string, k: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(at(a, i) + (at(b, i) - at(a, i)) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Forest green for a province with nothing to show, then olive, lighter as the figure grows. */
export function provinceColor(share: number): string {
  return share > 0 ? mix("#6B8040", "#B4C77C", share) : "#2A5637";
}

/** Style of the relief map: one set of layers, four looks (relief, plan, satellite, hybrid). */
import type { FilterSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

import { GABON_AND_SEA, PROVINCE_RINGS } from "../data/gabonProvinces";

export type Look = "terrain" | "standard" | "satellite" | "hybrid";
export type Rgb = string;

/** Heights are drawn larger than life, and more so from afar: Gabon culminates near 1 000 m over 600 km. */
const RELIEF_STOPS: [number, number][] = [
  [5, 44],
  [7, 26],
  [9, 12],
  [11, 6.5],
  [13, 4],
  [15, 2.6],
];

export function reliefAt(zoom: number): number {
  const next = RELIEF_STOPS.findIndex(([z]) => z >= zoom);
  if (next === 0) return RELIEF_STOPS[0][1];
  if (next < 0) return RELIEF_STOPS[RELIEF_STOPS.length - 1][1];
  const [z0, a] = RELIEF_STOPS[next - 1];
  const [z1, b] = RELIEF_STOPS[next];
  return a * (b / a) ** ((zoom - z0) / (z1 - z0));
}
/** Data tiles are added under this layer, shapes over it. */
export const SLOT = "fn-slot";
/** Trees stand in volume from this zoom. */
export const TREES_FROM = 13;

interface Palette {
  land: Rgb;
  wood: Rgb;
  grass: Rgb;
  water: Rgb;
  river: Rgb;
  road: Rgb;
  border: Rgb;
  province: Rgb;
  glow: Rgb;
  veil: Rgb;
  veilOpacity: number;
  shadow: Rgb;
  light: Rgb;
  accent: Rgb;
  shade: number;
  text: Rgb;
  soft: Rgb;
  sea: Rgb;
  halo: Rgb;
}

const NIGHT: Palette = {
  land: "#35583A",
  wood: "#2A4F34",
  grass: "#5E7A45",
  water: "#0E2B2C",
  river: "#4F8783",
  road: "#A9A671",
  border: "#C9CFA8",
  province: "#E3C66A",
  glow: "#D9B44A",
  veil: "#0A1C12",
  veilOpacity: 0.58,
  shadow: "#06170D",
  light: "#C6D79A",
  accent: "#12301C",
  shade: 0.85,
  text: "#FFFFFF",
  soft: "#D5DEC2",
  sea: "#8FB5B0",
  halo: "rgba(9,28,17,0.85)",
};

const DAY: Palette = {
  land: "#EDF0E0",
  wood: "#CBDBB5",
  grass: "#E3E8C6",
  water: "#B9D3D4",
  river: "#8DB7BA",
  road: "#CDB98C",
  border: "#8B9678",
  province: "#1E4429",
  glow: "#6E8F3C",
  veil: "#F5F6F0",
  veilOpacity: 0.62,
  shadow: "#5F7350",
  light: "#FFFFFF",
  accent: "#8FA078",
  shade: 0.5,
  text: "#12301C",
  soft: "#4C5B41",
  sea: "#3E7478",
  halo: "rgba(255,255,255,0.9)",
};

const IMAGERY: Palette = { ...NIGHT, province: "#F2D983", veilOpacity: 0.5, shade: 0.3, road: "#F0E6BE", halo: "rgba(6,18,11,0.9)" };

export function paletteOf(look: Look): Palette {
  return look === "standard" ? DAY : look === "terrain" ? NIGHT : IMAGERY;
}

const ringOf = (flat: number[]): [number, number][] => {
  const ring = Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i] / 1000, flat[2 * i + 1] / 1000] as [number, number]);
  const [first] = ring;
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
};

const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

const NAME = ["coalesce", ["get", "name:fr"], ["get", "name:latin"], ["get", "name"]] as never;
const STATE = (key: string) => ["boolean", ["feature-state", key], false];
const REGULAR = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
const ITALIC = ["Noto Sans Italic"];
const classes = (...names: string[]) => ["match", ["get", "class"], names, true, false] as unknown as FilterSpecification;
const byZoom = (...stops: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops] as never;

/** Same layers in the same order for every look: only colours and visibility change. */
export function layersFor(look: Look): LayerSpecification[] {
  const c = paletteOf(look);
  const drawn = look === "terrain" || look === "standard";
  const named = look !== "satellite";
  const show = (on: boolean) => ({ visibility: on ? ("visible" as const) : ("none" as const) });
  const words = (size: never, font: string[]) => ({ "text-field": NAME, "text-font": font, "text-size": size, "text-max-width": 8, ...show(named) });
  const ink = (color: Rgb, width = 1.4) => ({ "text-color": color, "text-halo-color": c.halo, "text-halo-width": width, "text-halo-blur": 0.4 });
  return [
    { id: "land", type: "background", paint: { "background-color": c.land } },
    { id: "imagery", type: "raster", source: "imagery", layout: show(!drawn), paint: { "raster-fade-duration": 200 } },
    {
      id: "grass",
      type: "fill",
      source: "plan",
      "source-layer": "landcover",
      filter: classes("grass", "farmland"),
      layout: show(drawn),
      paint: { "fill-color": c.grass, "fill-opacity": 0.7, "fill-antialias": false },
    },
    {
      id: "wood",
      type: "fill",
      source: "plan",
      "source-layer": "landcover",
      filter: classes("wood"),
      layout: show(drawn),
      paint: { "fill-color": c.wood, "fill-opacity": 0.85, "fill-antialias": false },
    },
    {
      id: "relief",
      type: "hillshade",
      source: "heights",
      paint: {
        "hillshade-exaggeration": byZoom(5, Math.min(1, c.shade * 1.3), 10, c.shade),
        "hillshade-shadow-color": c.shadow,
        "hillshade-highlight-color": c.light,
        "hillshade-accent-color": c.accent,
        "hillshade-illumination-direction": 315,
      },
    },
    { id: "water", type: "fill", source: "plan", "source-layer": "water", layout: show(drawn), paint: { "fill-color": c.water } },
    {
      id: "river",
      type: "line",
      source: "plan",
      "source-layer": "waterway",
      layout: show(named),
      paint: { "line-color": c.river, "line-width": byZoom(6, 0.6, 10, 1.4, 14, 3), "line-opacity": 0.8 },
    },
    {
      id: "track",
      type: "line",
      source: "plan",
      "source-layer": "transportation",
      minzoom: 10,
      filter: classes("minor", "track", "service", "path", "tertiary"),
      layout: show(named),
      paint: { "line-color": c.road, "line-width": byZoom(10, 0.4, 14, 1.6), "line-opacity": 0.55 },
    },
    {
      id: "rail",
      type: "line",
      source: "plan",
      "source-layer": "transportation",
      filter: classes("rail"),
      layout: show(named),
      paint: { "line-color": c.soft, "line-width": byZoom(6, 0.6, 14, 2), "line-dasharray": [4, 2], "line-opacity": 0.7 },
    },
    {
      id: "road",
      type: "line",
      source: "plan",
      "source-layer": "transportation",
      filter: classes("motorway", "trunk", "primary", "secondary"),
      layout: { "line-cap": "round", "line-join": "round", ...show(named) },
      paint: { "line-color": c.road, "line-width": byZoom(5, 0.5, 9, 1.4, 14, 4), "line-opacity": 0.75 },
    },
    {
      id: "border",
      type: "line",
      source: "plan",
      "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      layout: show(named),
      paint: { "line-color": c.border, "line-width": 1, "line-opacity": 0.55 },
    },
    { id: "veil", type: "fill", source: "veil", layout: show(false), paint: { "fill-color": c.veil, "fill-opacity": c.veilOpacity, "fill-antialias": false } },
    {
      id: "province-fill",
      type: "fill",
      source: "provinces",
      layout: show(false),
      paint: { "fill-color": c.glow, "fill-opacity": ["case", STATE("active"), 0.1, STATE("hover"), 0.2, 0] as never, "fill-antialias": false },
    },
    {
      id: "province-glow",
      type: "line",
      source: "provinces",
      layout: { "line-join": "round", ...show(false) },
      paint: { "line-color": c.glow, "line-width": byZoom(5, 7, 10, 14), "line-blur": byZoom(5, 7, 10, 14), "line-opacity": 0.4 },
    },
    {
      id: "province-line",
      type: "line",
      source: "provinces",
      layout: { "line-join": "round", ...show(false) },
      paint: { "line-color": c.province, "line-width": byZoom(5, 1.2, 10, 2.4), "line-opacity": 0.95 },
    },
    { id: SLOT, type: "background", layout: show(false), paint: { "background-opacity": 0 } },
    {
      id: "shape-fill",
      type: "fill",
      source: "shapes",
      filter: ["==", ["geometry-type"], "Polygon"],
      layout: { "fill-sort-key": ["get", "z"] },
      paint: { "fill-color": ["get", "fill"], "fill-opacity": ["case", STATE("hover"), 1, 0.8] as never, "fill-antialias": false },
    },
    {
      id: "shape-glow",
      type: "line",
      source: "shapes",
      layout: { "line-join": "round" },
      paint: { "line-color": ["get", "stroke"], "line-width": 8, "line-blur": 8, "line-opacity": 0.45 },
    },
    {
      id: "shape-line",
      type: "line",
      source: "shapes",
      layout: { "line-join": "round", "line-cap": "round", "line-sort-key": ["get", "z"] },
      paint: { "line-color": ["get", "stroke"], "line-width": ["+", ["get", "width"], ["case", STATE("hover"), 1.6, 0]] as never },
    },
    {
      id: "tree",
      type: "fill-extrusion",
      source: "trees",
      minzoom: TREES_FROM,
      paint: {
        "fill-extrusion-color": ["get", "color"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-height": ["get", "top"],
        "fill-extrusion-opacity": 0.96,
      },
    },
    {
      id: "river-name",
      type: "symbol",
      source: "plan",
      "source-layer": "waterway",
      minzoom: 8,
      layout: { ...words(11 as never, ITALIC), "symbol-placement": "line", "symbol-spacing": 420 },
      paint: ink(c.sea, 1.2),
    },
    {
      id: "sea-name",
      type: "symbol",
      source: "plan",
      "source-layer": "water_name",
      layout: { ...words(13 as never, ITALIC), "text-letter-spacing": 0.12 },
      paint: ink(c.sea, 0.8),
    },
    {
      id: "village",
      type: "symbol",
      source: "plan",
      "source-layer": "place",
      minzoom: 9,
      filter: classes("village", "hamlet"),
      layout: words(11 as never, REGULAR),
      paint: ink(c.soft),
    },
    {
      id: "town",
      type: "symbol",
      source: "plan",
      "source-layer": "place",
      minzoom: 5.4,
      filter: classes("town"),
      layout: words(byZoom(6, 11, 12, 15), REGULAR),
      paint: ink(c.text),
    },
    {
      id: "city",
      type: "symbol",
      source: "plan",
      "source-layer": "place",
      filter: classes("city"),
      layout: words(byZoom(5, 12, 12, 19), BOLD),
      paint: ink(c.text),
    },
    {
      id: "country",
      type: "symbol",
      source: "plan",
      "source-layer": "place",
      maxzoom: 8,
      filter: ["all", classes("country") as never, ["!=", ["get", "iso_a2"], "GA"]],
      layout: { ...words(byZoom(4, 11, 7, 15), REGULAR), "text-transform": "uppercase", "text-letter-spacing": 0.16 },
      paint: { ...ink(c.soft, 1), "text-opacity": 0.75 },
    },
  ];
}

export const FRAME_LAYERS = ["veil", "province-fill", "province-glow", "province-line"];

const HEIGHTS = {
  type: "raster-dem" as const,
  tiles: ["heights://{z}/{x}/{y}"],
  encoding: "terrarium" as const,
  tileSize: 256,
  maxzoom: 13,
};

export function skyOf(look: Look) {
  const day = look === "standard";
  return {
    "sky-color": day ? "#CFE0E2" : "#1C4A3A",
    "horizon-color": day ? "#F5F6F0" : "#C9B878",
    "fog-color": day ? "#F0F2E6" : "#12301C",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.7,
    "fog-ground-blend": 0.75,
  };
}

export function styleFor(look: Look): StyleSpecification {
  return {
    version: 8,
    transition: { duration: 0, delay: 0 },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sky: skyOf(look),
    sources: {
      plan: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      heights: { ...HEIGHTS, attribution: "Relief : Mapzen, SRTM, ETOPO1" },
      ground: HEIGHTS,
      imagery: {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        maxzoom: 18,
        attribution: "Imagerie © Esri",
      },
      veil: {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [WORLD, ringOf(GABON_AND_SEA)] } },
      },
      provinces: {
        type: "geojson",
        promoteId: "code",
        attribution: "Provinces : geoBoundaries, CC BY-SA 3.0",
        data: {
          type: "FeatureCollection",
          features: Object.entries(PROVINCE_RINGS).map(([code, flat]) => ({
            type: "Feature",
            properties: { code },
            geometry: { type: "Polygon", coordinates: [ringOf(flat)] },
          })),
        },
      },
      trees: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      shapes: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
    layers: layersFor(look),
  };
}

type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** What the screen covers seen from above, whatever the tilt: the horizon would load half of Africa. */
export function viewOf(center: { lat: number; lng: number }, zoom: number, width: number, height: number, bearing = 0): Region {
  const world = 512 * 2 ** zoom;
  const turn = (bearing * Math.PI) / 180;
  const w = Math.abs(width * Math.cos(turn)) + Math.abs(height * Math.sin(turn));
  const h = Math.abs(height * Math.cos(turn)) + Math.abs(width * Math.sin(turn));
  const lon = (w * 360) / world;
  const lat = ((h * 360) / world) * Math.cos((center.lat * Math.PI) / 180);
  return { latitude: center.lat, longitude: center.lng, latitudeDelta: lat, longitudeDelta: lon };
}

/** Closest zoom showing the whole region in this window. */
export function zoomOf(r: Region, width: number, height: number): number {
  const x = (width * 360) / (512 * Math.max(r.longitudeDelta, 1e-5));
  const span = mercator(r.latitude + r.latitudeDelta / 2) - mercator(r.latitude - r.latitudeDelta / 2);
  const y = (height * 2 * Math.PI) / (512 * Math.max(span, 1e-7));
  return Math.max(2, Math.min(17, Math.log2(Math.min(x, y))));
}

/** « 0,512° S · 11,420° E » */
export function positionFr(lat: number, lon: number): string {
  const one = (v: number, plus: string, minus: string) => `${Math.abs(v).toFixed(3).replace(".", ",")}° ${v < 0 ? minus : plus}`;
  return `${one(lat, "N", "S")} · ${one(lon, "E", "O")}`;
}

/** Rim of a cluster: the share of each stage, as a ring of colours. */
export function rimOf(parts: { color: string; n: number }[]): string {
  const total = parts.reduce((sum, p) => sum + p.n, 0);
  if (!total) return "#D9B44A";
  let at = 0;
  const stops = parts
    .filter((p) => p.n > 0)
    .map((p) => {
      const from = at;
      at += (p.n / total) * 360;
      return `${p.color} ${from.toFixed(1)}deg ${at.toFixed(1)}deg`;
    });
  return `conic-gradient(${stops.join(", ")})`;
}

const STEPS = [1, 2, 5];

/** A round distance about 90 px wide at the centre of the map. */
export function scaleOf(metresPerPixel: number): { label: string; width: number } {
  const target = metresPerPixel * 90;
  const power = 10 ** Math.floor(Math.log10(target));
  const metres = power * (STEPS.filter((s) => s * power <= target).pop() ?? 1);
  return { label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, width: metres / metresPerPixel };
}

/** A circle on the ground, as a closed outline of 64 sides. */
export function circleRing(center: { latitude: number; longitude: number }, radius: number): [number, number][] {
  const lat = radius / 111320;
  const lon = lat / Math.cos((center.latitude * Math.PI) / 180);
  return Array.from({ length: 65 }, (_, i) => {
    const a = ((i % 64) / 64) * 2 * Math.PI;
    return [center.longitude + lon * Math.cos(a), center.latitude + lat * Math.sin(a)];
  });
}

export interface Stem {
  latitude: number;
  longitude: number;
  color: string;
  /** A tree still on its stump: once felled, a stump and a log are drawn. */
  standing: boolean;
}

const TRUNK = "#6B4A2B";
const CROWN: [from: number, to: number, radius: number, light: number][] = [
  [0.46, 0.62, 0.2, -0.16],
  [0.58, 0.8, 0.28, 0],
  [0.77, 0.92, 0.2, 0.14],
  [0.9, 1, 0.1, 0.26],
];

/** The same colour, lighter (0 to 1) or darker (-1 to 0). */
export function toned(hex: string, by: number): string {
  const to = by > 0 ? 255 : 0;
  const part = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - Math.abs(by)) + to * Math.abs(by));
  return `rgb(${part(1)},${part(3)},${part(5)})`;
}

/** Trees keep a readable size on screen: larger than life until the ground is close. */
export const treeHeight = (zoom: number) => 45 * Math.max(1, 2 ** (17.2 - zoom));

type Block = { type: "Feature"; properties: { color: string; base: number; top: number }; geometry: { type: "Polygon"; coordinates: [number, number][][] } };

/** Drawings of trees, not their measured shape: only the place and the stage come from the register. */
export function standOf(stems: Stem[], zoom: number): Block[] {
  const h = treeHeight(zoom);
  return stems.flatMap((s) => {
    const north = 1 / 111320;
    const east = north / Math.cos((s.latitude * Math.PI) / 180);
    const block = (outline: [number, number][], color: string, base: number, top: number): Block => ({
      type: "Feature",
      properties: { color, base, top },
      geometry: { type: "Polygon", coordinates: [outline.map(([x, y]) => [s.longitude + x * east, s.latitude + y * north])] },
    });
    const round = (radius: number, sides = 9) =>
      Array.from({ length: sides + 1 }, (_, i): [number, number] => {
        const a = ((i % sides) / sides) * 2 * Math.PI;
        return [radius * Math.cos(a), radius * Math.sin(a)];
      });
    if (!s.standing) {
      const [w, l] = [0.04 * h, 0.36 * h];
      const log: [number, number][] = [[0.12 * h, -w], [0.12 * h + l, -w], [0.12 * h + l, w], [0.12 * h, w], [0.12 * h, -w]];
      return [block(round(0.075 * h), TRUNK, 0, 0.09 * h), block(log, s.color, 0, 0.09 * h)];
    }
    return [
      block(round(0.035 * h, 6), TRUNK, 0, 0.5 * h),
      ...CROWN.map(([from, to, radius, light]) => block(round(radius * h), toned(s.color, light), from * h, to * h)),
    ];
  });
}

/**
 * Relief map of the browser (MapLibre, WebGL), behind the same props as `react-native-maps`.
 * `WebMaps` picks it when the browser can draw it and falls back to Leaflet otherwise.
 * Its worker is a file of ours (`public/`), of the same version as the package.
 */
import type { GeoJSONSource, LngLatLike, Map as GlMap, MapGeoJSONFeature, MapMouseEvent, Marker as GlMarker } from "maplibre-gl";
import React, { createContext, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { View } from "react-native";

import { fr } from "../i18n/fr";
import { circleRing, FRAME_LAYERS, layersFor, Look, positionFr, RELIEF_FACTOR, rimOf, scaleOf, skyOf, SLOT, styleFor, viewOf, zoomOf } from "./glStyle";
import type { LatLng, MapViewHandle, MapViewProps, MarkerProps, OnPress, PathProps, Region } from "./mapTypes";

require("maplibre-gl/dist/maplibre-gl.css");

type Engine = typeof import("maplibre-gl");
type Shape = { rings: [number, number][][]; line?: boolean; stroke: string; fill: string; width: number; z: number; press: OnPress };

interface Gl {
  map: GlMap;
  engine: Engine;
  put: (id: number, shape: Shape | null) => void;
}

const WORKER = "/maplibre-worker-5.24.2.js";
/** Room left around a region: a tilted view shows less of it. */
const MARGIN = 0.3;
/** The country is read almost from above, a forest from its slopes. */
const tiltAt = (zoom: number) => Math.max(34, Math.min(60, 34 + (zoom - 6) * 5));
const DRAW_MS = 1100;

const GlContext = createContext<Gl | null>(null);
export const useGl = () => useContext(GlContext);

let loading: Promise<Engine> | null = null;
export function loadEngine(): Promise<Engine> {
  loading ??= import("maplibre-gl/dist/maplibre-gl-csp")
    .then((mod) => {
      const engine = ((mod as unknown as { default?: Engine }).default ?? mod) as Engine;
      engine.setWorkerUrl(WORKER);
      return engine;
    })
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

const STYLE = `
.fn-gl .maplibregl-ctrl-attrib { background: rgba(9,28,17,0.62); color: #D5DEC2; font: 11px AtkinsonHyperlegible_400Regular, sans-serif; border-top-left-radius: 8px; }
.fn-gl .maplibregl-ctrl-attrib a { color: #E3C66A; }
.fn-gl .maplibregl-canvas:focus-visible { outline: 2px solid #D9B44A; outline-offset: -3px; }
.fn-pin { width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; border: 2.5px solid #fff; cursor: pointer; box-shadow: 0 0 0 5px color-mix(in srgb, var(--c) 34%, transparent), 0 3px 10px rgba(6,18,11,0.5); background: var(--c); }
.fn-pin:hover { box-shadow: 0 0 0 8px color-mix(in srgb, var(--c) 40%, transparent), 0 3px 10px rgba(6,18,11,0.5); }
.fn-gather { display: flex; align-items: center; justify-content: center; border-radius: 50%; cursor: pointer; box-shadow: 0 0 0 7px rgba(227,198,106,0.16), 0 8px 22px rgba(6,18,11,0.5); }
.fn-gather > span { display: flex; align-items: center; justify-content: center; width: calc(100% - 10px); height: calc(100% - 10px); border-radius: 50%; background: #12301C; color: #fff; font: 700 17px BarlowSemiCondensed_700Bold, sans-serif; }
.fn-gather:hover { box-shadow: 0 0 0 11px rgba(227,198,106,0.24), 0 8px 22px rgba(6,18,11,0.5); }
.fn-flag { width: 22px; height: 60px; cursor: pointer; filter: drop-shadow(0 4px 6px rgba(6,18,11,0.45)); }
.fn-flag::before { content: ""; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; box-sizing: border-box; border: 2.5px solid #fff; border-radius: 3px; background: var(--c); transform: rotate(45deg); }
.fn-flag::after { content: ""; position: absolute; left: 10px; top: 24px; width: 2px; height: 12px; background: linear-gradient(#fff, rgba(255,255,255,0)); }
.fn-flag:hover::before { background: #fff; }
.fn-pin, .fn-gather { transition: box-shadow 160ms ease-out; }
.fn-pin:focus-visible, .fn-gather:focus-visible, .fn-flag:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.maplibregl-popup.fn-tip { pointer-events: none; z-index: 60; }
.fn-gl .maplibregl-ctrl-top-left .maplibregl-ctrl-attrib { max-width: 270px; background: rgba(12,34,21,0.8); }
.fn-tip .maplibregl-popup-content { background: #12301C; color: #fff; border-radius: 10px; padding: 9px 13px; font: 13px/18px AtkinsonHyperlegible_400Regular, sans-serif; box-shadow: 0 8px 24px rgba(6,18,11,0.45); }
.fn-tip.maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: #12301C; }
.fn-tools { position: absolute; right: 10px; bottom: 34px; display: flex; flex-direction: column; border-radius: 10px; overflow: hidden; background: rgba(12,34,21,0.94); border: 1px solid rgba(227,198,106,0.38); box-shadow: 0 6px 18px rgba(6,18,11,0.35); }
.fn-tools button { width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border: 0; padding: 0; background: transparent; color: #fff; cursor: pointer; font: 700 15px BarlowSemiCondensed_700Bold, sans-serif; }
.fn-tools button + button { border-top: 1px solid rgba(255,255,255,0.12); }
.fn-tools button:hover { background: rgba(255,255,255,0.12); }
.fn-tools button:focus-visible { outline: 2px solid #D9B44A; outline-offset: -3px; }
.fn-tools button[aria-pressed="true"] { background: #C99A1E; color: #12301C; }
.fn-read { position: absolute; right: 60px; bottom: 34px; display: flex; align-items: center; gap: 14px; height: 32px; padding: 0 14px; border-radius: 8px; pointer-events: none; background: rgba(12,34,21,0.94); color: #fff; font: 12px AtkinsonHyperlegible_400Regular, sans-serif; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fn-scale { border: 1px solid #D9B44A; border-top: 0; height: 6px; box-sizing: border-box; }
.fn-small .fn-tools { bottom: 84px; right: 18px; }
.fn-small .fn-zoom { display: none !important; }
@media (prefers-reduced-motion: reduce) { .fn-pin, .fn-gather { transition: none; } }
`;

function dress() {
  if (document.getElementById("fn-gl-style")) return;
  const tag = document.createElement("style");
  tag.id = "fn-gl-style";
  tag.textContent = STYLE;
  document.head.appendChild(tag);
}

const lookOf = (mapType?: string): Look =>
  mapType === "terrain" || mapType === "satellite" || mapType === "hybrid" ? mapType : "standard";
const at = (c: LatLng): [number, number] => [c.longitude, c.latitude];
const eventAt = (p: { lng: number; lat: number }) => ({ nativeEvent: { coordinate: { latitude: p.lat, longitude: p.lng } } });
/** Lets the height of the ground follow again once a movement ends: the library keeps it frozen otherwise. */
const GROUND = { freezeElevation: true };
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function regionOf(map: GlMap): Region {
  const { clientWidth, clientHeight } = map.getContainer();
  return viewOf(map.getCenter(), map.getZoom(), clientWidth, clientHeight, map.getBearing());
}

function paint(map: GlMap, look: Look) {
  for (const layer of layersFor(look)) {
    if (FRAME_LAYERS.includes(layer.id) === false && layer.id !== SLOT) {
      const visibility = (layer.layout as { visibility?: "visible" | "none" } | undefined)?.visibility;
      if (visibility) map.setLayoutProperty(layer.id, "visibility", visibility);
    }
    for (const [key, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, key as never, value as never);
  }
  map.setSky(skyOf(look));
}

type Props = MapViewProps & { handle: React.Ref<MapViewHandle>; onFail: () => void };

export default function GlMapView(props: Props) {
  const { style, initialRegion, region, mapType, testID, children, handle, onFail } = props;
  const look = lookOf(mapType);
  const host = useRef<HTMLDivElement | null>(null);
  const [gl, setGl] = useState<Gl | null>(null);
  const [tilted, setTilted] = useState(look === "terrain");
  const [bearing, setBearing] = useState(0);
  const first = useRef({ look, tilted });
  first.current = { look, tilted };
  const handlers = useRef(props);
  handlers.current = props;

  useEffect(() => {
    let dead = false;
    let map: GlMap | null = null;
    dress();
    loadEngine()
      .then((engine) => {
        const box = host.current;
        if (dead || !box) return;
        const start = region ?? initialRegion ?? { latitude: -0.8, longitude: 11.6, latitudeDelta: 6, longitudeDelta: 6 };
        const zoom = zoomOf(start, box.clientWidth, box.clientHeight);
        const m = new engine.Map({
          container: box,
          style: styleFor(first.current.look),
          center: at(start),
          zoom: zoom - MARGIN,
          minZoom: 3,
          maxZoom: 18,
          maxPitch: 72,
          attributionControl: false,
          locale: { "Map.Title": fr.map.title },
        });
        map = m;
        const small = box.clientWidth < 700;
        m.addControl(new engine.AttributionControl({ compact: small }), small ? "top-left" : "bottom-right");
        const shapes = new Map<number, Shape>();
        let queued = 0;
        const draw = () => {
          queued = 0;
          (m.getSource("shapes") as GeoJSONSource | undefined)?.setData({
            type: "FeatureCollection",
            features: [...shapes].map(([id, s]) => ({
              type: "Feature",
              id,
              properties: { stroke: s.stroke, fill: s.fill, width: s.width, z: s.z },
              geometry: s.line ? { type: "LineString", coordinates: s.rings[0] } : { type: "Polygon", coordinates: s.rings },
            })),
          });
        };
        const put = (id: number, shape: Shape | null) => {
          if (shape) shapes.set(id, shape);
          else shapes.delete(id);
          if (!queued && !dead) queued = requestAnimationFrame(draw);
        };
        const pressed = (e: MapMouseEvent): OnPress => {
          const hits: MapGeoJSONFeature[] = m.queryRenderedFeatures(e.point, { layers: ["shape-fill", "shape-line"] });
          return hits
            .map((f) => shapes.get(Number(f.id)))
            .filter((s): s is Shape => Boolean(s?.press))
            .sort((a, b) => b.z - a.z)[0]?.press;
        };
        m.on("click", (e) => {
          const press = pressed(e);
          (press ?? handlers.current.onPress)?.(eventAt(e.lngLat));
        });
        m.on("mousemove", (e) => {
          if (m.isStyleLoaded()) m.getCanvas().style.cursor = pressed(e) ? "pointer" : "";
        });
        m.on("contextmenu", (e) => handlers.current.onLongPress?.(eventAt(e.lngLat)));
        m.on("moveend", (e) => {
          // The ground met on arrival moves the camera: bring the place back to the middle.
          const goal = (e as unknown as { flight?: { center: [number, number]; zoom: number } }).flight;
          if (goal && m.getTerrain()) {
            const seen = m.project(goal.center);
            const { clientWidth, clientHeight } = m.getContainer();
            if (Math.hypot(seen.x - clientWidth / 2, seen.y - clientHeight / 2) > 12) {
              m.easeTo({ ...goal, ...GROUND, duration: still() ? 0 : 350 });
              return;
            }
          }
          handlers.current.onRegionChangeComplete?.(regionOf(m));
        });
        m.on("rotate", () => setBearing(m.getBearing()));
        m.getCanvas().addEventListener("webglcontextlost", () => {
          if (!dead) handlers.current.onFail();
        });
        m.once("style.load", () => {
          if (dead) return;
          paint(m, first.current.look);
          setGl({ map: m, engine, put });
          handlers.current.onRegionChangeComplete?.(regionOf(m));
        });
      })
      .catch(() => {
        if (!dead) onFail();
      });
    return () => {
      dead = true;
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const map = gl?.map ?? null;

  useEffect(() => {
    if (map) paint(map, look);
  }, [map, look]);

  useEffect(() => {
    if (!map) return;
    map.setTerrain(tilted ? { source: "ground", exaggeration: RELIEF_FACTOR } : null);
    map.easeTo({ ...GROUND, pitch: tilted ? tiltAt(map.getZoom()) : 0, ...(tilted ? {} : { bearing: 0 }), duration: still() ? 0 : DRAW_MS });
  }, [map, tilted]);

  useImperativeHandle(
    handle,
    () => ({
      animateToRegion: (r: Region) => {
        if (!map) return;
        const { clientWidth, clientHeight } = map.getContainer();
        const zoom = zoomOf(r, clientWidth, clientHeight) - MARGIN;
        map.flyTo({ ...GROUND, center: at(r), zoom, ...(map.getTerrain() ? { pitch: tiltAt(zoom) } : {}), duration: still() ? 0 : 1400, curve: 1.3 }, { flight: { center: at(r), zoom } });
      },
      fitToCoordinates: (coords, opts) => {
        if (!map || coords.length === 0) return;
        const lons = coords.map((c) => c.longitude);
        const lats = coords.map((c) => c.latitude);
        const p = opts?.edgePadding ?? {};
        map.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
          padding: { top: p.top ?? 20, right: p.right ?? 20, bottom: p.bottom ?? 20, left: p.left ?? 20 },
          maxZoom: 17,
        });
      },
    }),
    [map],
  );

  return (
    <View style={[style as object, { backgroundColor: look === "standard" ? "#EDF0E0" : "#12301C", overflow: "hidden" }]} testID={testID}>
      <div ref={host} className="fn-gl" style={{ position: "absolute", inset: 0 }} />
      <GlContext.Provider value={gl}>
        {gl ? children : null}
        {gl ? <Readout gl={gl} /> : null}
      </GlContext.Provider>
      {map ? (
        <div className={map.getContainer().clientWidth < 700 ? "fn-small" : undefined}>
        <div className="fn-tools">
          <button type="button" aria-pressed={tilted} title={fr.map.tilt} aria-label={fr.map.tilt} onClick={() => setTilted((on) => !on)}>
            3D
          </button>
          <button
            type="button"
            title={fr.map.north}
            aria-label={fr.map.north}
            onClick={() => map.easeTo({ ...GROUND, bearing: 0, duration: still() ? 0 : 500 })}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden>
              <path d="M10 1.5 13.4 10H6.6Z" fill="#E3C66A" />
              <path d="M10 18.5 6.6 10h6.8Z" fill="#FFFFFF" opacity="0.7" />
            </svg>
          </button>
          <button type="button" className="fn-zoom" title={fr.map.zoomIn} aria-label={fr.map.zoomIn} onClick={() => map.zoomIn(GROUND)}>
            <Sign plus />
          </button>
          <button type="button" className="fn-zoom" title={fr.map.zoomOut} aria-label={fr.map.zoomOut} onClick={() => map.zoomOut(GROUND)}>
            <Sign />
          </button>
        </div>
        </div>
      ) : null}
    </View>
  );
}

function Sign({ plus = false }: { plus?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d={plus ? "M2 8h12M8 2v12" : "M2 8h12"} />
    </svg>
  );
}

/** Position and height under the pointer, scale of the view. */
function Readout({ gl }: { gl: Gl }) {
  const { map } = gl;
  const [spot, setSpot] = useState("");
  const [scale, setScale] = useState(() => ({ label: "", width: 0 }));
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const lat = map.getCenter().lat;
      setScale(scaleOf((40075016.7 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom())));
    };
    const move = (e: MapMouseEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const raised = map.getTerrain() ? map.queryTerrainElevation(e.lngLat as LngLatLike) : null;
        const height = raised == null ? null : Math.round(raised / RELIEF_FACTOR);
        setSpot([positionFr(e.lngLat.lat, e.lngLat.lng), height != null && height > 0 ? fr.map.altitude(height) : null].filter(Boolean).join(" · "));
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      setSpot("");
    };
    measure();
    map.on("mousemove", move);
    map.on("mouseout", leave);
    map.on("moveend", measure);
    return () => {
      cancelAnimationFrame(frame);
      map.off("mousemove", move);
      map.off("mouseout", leave);
      map.off("moveend", measure);
    };
  }, [map]);
  if (map.getContainer().clientWidth < 700) return null;
  return (
    <div className="fn-read">
      {spot ? <span>{spot}</span> : null}
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {scale.label}
        <span className="fn-scale" style={{ width: scale.width }} />
      </span>
    </div>
  );
}

const PIN: Record<string, string> = { red: "#C0392B", green: "#2E7D32", blue: "#1F6FB2", orange: "#E67E22", gold: "#D4A017" };

export function GlMarkerMark(props: MarkerProps) {
  const gl = useGl();
  const { coordinate, title, description, pinColor, badge, parts, raised, zIndex } = props;
  const press = useRef(props.onPress);
  press.current = props.onPress;
  const rim = parts ? rimOf(parts) : "#D9B44A";
  useEffect(() => {
    if (!gl) return undefined;
    const { map, engine } = gl;
    const node = document.createElement("div");
    if (badge) {
      const size = badge > 99 ? 58 : badge > 9 ? 52 : 44;
      node.className = "fn-gather";
      Object.assign(node.style, { width: `${size}px`, height: `${size}px`, background: rim });
      const figure = document.createElement("span");
      figure.textContent = String(Number(badge));
      node.appendChild(figure);
    } else {
      node.className = raised ? "fn-flag" : "fn-pin";
      node.style.setProperty("--c", PIN[pinColor ?? ""] ?? pinColor ?? "#C0392B");
    }
    node.style.zIndex = String(zIndex ?? 1);
    const marker: GlMarker = new engine.Marker({ element: node, anchor: raised ? "bottom" : "center", opacityWhenCovered: "0.35" }).setLngLat(at(coordinate)).addTo(map);
    node.setAttribute("aria-label", [title, description].filter(Boolean).join(", ") || String(badge ?? ""));
    const act = (e: Event) => {
      e.stopPropagation();
      press.current?.({ nativeEvent: { coordinate } });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        act(e);
      }
    };
    node.addEventListener("click", act);
    node.addEventListener("keydown", key);
    if (press.current) {
      node.tabIndex = 0;
      node.setAttribute("role", "button");
    } else {
      node.setAttribute("role", "img");
    }
    const tip =
      title || description
        ? new engine.Popup({ className: "fn-tip", closeButton: false, closeOnClick: false, offset: raised ? 66 : badge ? 34 : 18, maxWidth: "300px" })
        : null;
    if (tip) {
      const lines = document.createElement("div");
      [title, description].filter(Boolean).forEach((text, i) => {
        const row = document.createElement(i ? "div" : "strong");
        row.textContent = text as string;
        lines.appendChild(row);
      });
      tip.setDOMContent(lines).setLngLat(at(coordinate));
    }
    const enter = () => tip?.addTo(map);
    const leave = () => tip?.remove();
    node.addEventListener("mouseenter", enter);
    node.addEventListener("mouseleave", leave);
    node.addEventListener("focus", enter);
    node.addEventListener("blur", leave);
    return () => {
      tip?.remove();
      marker.remove();
    };
  }, [gl, coordinate.latitude, coordinate.longitude, title, description, pinColor, badge, rim, raised, zIndex]);
  return null;
}

let nextShape = 1;

function useShape(build: () => Omit<Shape, "press" | "stroke" | "fill" | "width" | "z">, props: PathProps, deps: unknown[]) {
  const gl = useGl();
  const id = useRef(0);
  if (!id.current) id.current = nextShape++;
  const latest = useRef(props.onPress);
  latest.current = props.onPress;
  const { strokeColor, fillColor, strokeWidth, zIndex } = props;
  const pressable = Boolean(props.onPress);
  useEffect(() => {
    if (!gl) return undefined;
    gl.put(id.current, {
      ...build(),
      stroke: strokeColor ?? "#3B5A1E",
      fill: fillColor ?? "rgba(0,0,0,0)",
      width: strokeWidth ?? 1.5,
      z: zIndex ?? 1,
      press: pressable ? (e) => latest.current?.(e) : undefined,
    });
    return () => gl.put(id.current, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, strokeColor, fillColor, strokeWidth, zIndex, pressable, ...deps]);
}

const closed = (ring: LatLng[]): [number, number][] => {
  const out = ring.map(at);
  const [a] = out;
  const b = out[out.length - 1];
  return a && (a[0] !== b[0] || a[1] !== b[1]) ? [...out, a] : out;
};

export function GlPolygon(props: PathProps & { coordinates: LatLng[]; holes?: LatLng[][] }) {
  useShape(() => ({ rings: [props.coordinates, ...(props.holes ?? [])].map(closed) }), props, [props.coordinates, props.holes]);
  return null;
}

export function GlPolyline(props: PathProps & { coordinates: LatLng[] }) {
  useShape(() => ({ rings: [props.coordinates.map(at)], line: true }), props, [props.coordinates]);
  return null;
}

export function GlCircle(props: PathProps & { center: LatLng; radius: number }) {
  const { center, radius } = props;
  useShape(() => ({ rings: [circleRing(center, radius)] }), props, [center.latitude, center.longitude, radius]);
  return null;
}

let nextTiles = 1;

export function GlUrlTile(props: { urlTemplate: string; maximumZ?: number; zIndex?: number; opacity?: number }) {
  const gl = useGl();
  const { urlTemplate, maximumZ, opacity } = props;
  useEffect(() => {
    if (!gl) return undefined;
    const { map } = gl;
    const id = `tiles-${nextTiles++}`;
    map.addSource(id, { type: "raster", tiles: [urlTemplate], tileSize: 256, maxzoom: maximumZ ?? 19 });
    map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": opacity ?? 1 } }, SLOT);
    return () => {
      if (!map.getLayer(id)) return;
      map.removeLayer(id);
      map.removeSource(id);
    };
  }, [gl, urlTemplate, maximumZ, opacity]);
  return null;
}

/** The nine provinces drawn in light, the neighbouring countries veiled. */
export function GlFrame() {
  const gl = useGl();
  useEffect(() => {
    if (!gl) return undefined;
    const show = (on: boolean) =>
      FRAME_LAYERS.forEach((id) => gl.map.getLayer(id) && gl.map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(true);
    return () => {
      if (gl.map.style) show(false);
    };
  }, [gl]);
  return null;
}

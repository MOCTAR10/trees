/**
 * Relief map of the browser (MapLibre, WebGL), behind the same props as `react-native-maps`.
 * `WebMaps` picks it when the browser can draw it and falls back to Leaflet otherwise.
 * Its worker is a file of ours (`public/`), of the same version as the package.
 */
import type { GeoJSONSource, LngLatLike, Map as GlMap, MapMouseEvent, Marker as GlMarker } from "maplibre-gl";
import React, { createContext, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { View } from "react-native";

import { fr } from "../i18n/fr";
import { circleRing, FRAME_LAYERS, layersFor, Look, positionFr, reliefAt, rimOf, scaleOf, skyOf, SLOT, standOf, Stem, styleFor, TREES_FROM, viewOf, zoomOf } from "./glStyle";
import { inRing, provinceAt } from "../utils/places";
import { glLevel } from "./glSupport";
import { heightTile } from "./heights";
import ViewDeck, { DECK_STYLE } from "./ViewDeck";
import type { LatLng, MapViewHandle, MapViewProps, MarkerProps, OnPress, PathProps, Region } from "./mapTypes";

require("maplibre-gl/dist/maplibre-gl.css");

type Engine = typeof import("maplibre-gl");
type Shape = { rings: [number, number][][]; line?: boolean; stroke: string; fill: string; width: number; z: number; press: OnPress; title?: string; description?: string; size?: number };

/** Provinces answer the pointer only while the country is in view. */
const PROVINCES_UNTIL = 8.6;
export interface ProvinceArea {
  active?: string | null;
  onPress?: (code: string) => void;
  /** Name, then what is said of it. */
  describe?: (code: string) => [string, string?];
}

interface Gl {
  map: GlMap;
  engine: Engine;
  put: (id: number, shape: Shape | null) => void;
  provinces: { current: ProvinceArea | null };
}

const WORKER = "/maplibre-worker-5.24.2.js";
/** Room left around a region: a tilted view shows less of it. */
const MARGIN = 0.3;
/** The country is read almost from above, a forest from its slopes. */
const tiltAt = (zoom: number) => Math.max(44, Math.min(54, 44 + (zoom - 6) * 1.5));
const DRAW_MS = 1100;

const GlContext = createContext<Gl | null>(null);
export const useGl = () => useContext(GlContext);

let loading: Promise<Engine> | null = null;
export function loadEngine(): Promise<Engine> {
  loading ??= import("maplibre-gl/dist/maplibre-gl-csp")
    .then((mod) => {
      const engine = ((mod as unknown as { default?: Engine }).default ?? mod) as Engine;
      engine.setWorkerUrl(WORKER);
      engine.addProtocol("heights", heightTile);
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
.fn-pin.fn-tagged { width: auto; min-width: 26px; height: 26px; padding: 0 6px; border-radius: 13px; display: flex; align-items: center; justify-content: center; color: #fff; font: 700 13px BarlowSemiCondensed_700Bold, sans-serif; }
.fn-pin.fn-chosen { border-color: #E3C66A; box-shadow: 0 0 0 9px rgba(227,198,106,0.45), 0 3px 10px rgba(6,18,11,0.5); }
.fn-pin:hover { box-shadow: 0 0 0 8px color-mix(in srgb, var(--c) 40%, transparent), 0 3px 10px rgba(6,18,11,0.5); }
.fn-gather { display: flex; align-items: center; justify-content: center; border-radius: 50%; cursor: pointer; box-shadow: 0 0 0 7px rgba(227,198,106,0.16), 0 8px 22px rgba(6,18,11,0.5); }
.fn-gather > span { display: flex; align-items: center; justify-content: center; width: calc(100% - 10px); height: calc(100% - 10px); border-radius: 50%; background: #12301C; color: #fff; font: 700 17px BarlowSemiCondensed_700Bold, sans-serif; }
.fn-gather:hover { box-shadow: 0 0 0 11px rgba(227,198,106,0.24), 0 8px 22px rgba(6,18,11,0.5); }
.fn-flag { width: 22px; height: 40px; pointer-events: none !important; filter: drop-shadow(0 4px 6px rgba(6,18,11,0.45)); }
.fn-head { position: absolute; left: 2px; top: 2px; width: 18px; height: 18px; box-sizing: border-box; border: 2.5px solid #fff; border-radius: 3px; background: var(--c); transform: rotate(45deg); pointer-events: auto; cursor: pointer; }
.fn-head::after { content: ""; position: absolute; inset: -8px; }
.fn-holds { position: absolute; right: -3px; top: -3px; width: 15px; height: 15px; box-sizing: border-box; border: 2px solid #fff; border-radius: 3px; background: #C99A1E; transform: rotate(45deg); }
.fn-flag::after { content: ""; position: absolute; left: 10px; top: 24px; width: 2px; height: 16px; background: linear-gradient(#fff, rgba(255,255,255,0)); }
.fn-head:hover { border-color: #E3C66A; }
.fn-pin, .fn-gather { transition: box-shadow 160ms ease-out; }
.fn-pin:focus-visible, .fn-gather:focus-visible, .fn-flag:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.maplibregl-popup.fn-tip { pointer-events: none; z-index: 60; }
.fn-gl .maplibregl-ctrl-bottom-left .maplibregl-ctrl-attrib { max-width: 270px; background: rgba(12,34,21,0.8); }
.fn-tip .maplibregl-popup-content { background: #12301C; color: #fff; border-radius: 10px; padding: 9px 13px; font: 13px/18px AtkinsonHyperlegible_400Regular, sans-serif; box-shadow: 0 8px 24px rgba(6,18,11,0.45); }
.fn-tip.maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: #12301C; }
.fn-tip.maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: #12301C; }
.fn-read { position: absolute; right: 72px; bottom: 34px; display: flex; align-items: center; gap: 14px; height: 32px; padding: 0 14px; border-radius: 8px; pointer-events: none; background: rgba(12,34,21,0.94); color: #fff; font: 12px AtkinsonHyperlegible_400Regular, sans-serif; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fn-scale { border: 1px solid #D9B44A; border-top: 0; height: 6px; box-sizing: border-box; }
@media (prefers-reduced-motion: reduce) { .fn-pin, .fn-gather { transition: none; } }
`;

function dress() {
  if (document.getElementById("fn-gl-style")) return;
  const tag = document.createElement("style");
  tag.id = "fn-gl-style";
  tag.textContent = STYLE + DECK_STYLE;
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
type Flight = { center: [number, number]; zoom: number; pitch: number };
/** Taken by the card of a place, and by the bars above and under the map. */
const CARD = 372;
const BARS = { top: 60, bottom: 112 };

export default function GlMapView(props: Props) {
  const { style, initialRegion, region, mapType, testID, children, handle, onFail } = props;
  const look = lookOf(mapType);
  const host = useRef<HTMLDivElement | null>(null);
  const [gl, setGl] = useState<Gl | null>(null);
  const [tilted, setTilted] = useState(true);
  const [bearing, setBearing] = useState(0);
  const live = useRef({ look, tilted });
  live.current = { look, tilted };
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
        const zoom = zoomOf(start, box.clientWidth, box.clientHeight) - MARGIN;
        const m = new engine.Map({
          container: box,
          style: styleFor(live.current.look),
          center: at(start),
          zoom,
          minZoom: 3,
          maxZoom: 17.5,
          maxPitch: 70,
          attributionControl: false,
          ...(glLevel() === "light" ? { pixelRatio: 1, canvasContextAttributes: { antialias: false } } : {}),
          locale: { "Map.Title": fr.map.title },
        });
        map = m;
        const small = box.clientWidth < 700;
        m.addControl(new engine.AttributionControl({ compact: small }), small ? "bottom-left" : "bottom-right");
        if (small) m.once("load", () => box.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));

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
          if (shape) shapes.set(id, { ...shape, size: spanOf(shape.rings[0]) });
          else shapes.delete(id);
          if (!queued && !dead) queued = requestAnimationFrame(draw);
        };

        const provinces: Gl["provinces"] = { current: null };
        type Target = { source: string; id: number | string; press: OnPress; title?: string; description?: string };
        const under = (e: MapMouseEvent): Target | null => {
          // Worked out from the outlines: what is drawn may still be loading.
          const { lng, lat } = e.lngLat;
          const held = [...shapes].filter(([, s]) => !s.line && inRing(s.rings[0].flat(), lng, lat)).map(([id]) => id);
          const drawn = m.getLayer("shape-line") ? m.queryRenderedFeatures(e.point, { layers: ["shape-line"] }).map((f) => Number(f.id)) : [];
          const shape = [...held, ...drawn]
            .map((id) => ({ id, shape: shapes.get(id) }))
            .filter((s) => s.shape?.press)
            // The smallest wins: a concession inside a park stays within reach.
            .sort((a, b) => (b.shape?.z ?? 0) - (a.shape?.z ?? 0) || (a.shape?.size ?? 0) - (b.shape?.size ?? 0))[0];
          if (shape?.shape) return { source: "shapes", id: shape.id, press: shape.shape.press, title: shape.shape.title, description: shape.shape.description };
          const area = provinces.current;
          if (!area?.onPress || m.getZoom() > PROVINCES_UNTIL) return null;
          const code = provinceAt(lat, lng);
          if (!code) return null;
          const [title, description] = area.describe?.(code) ?? [];
          return { source: "provinces", id: code, press: () => area.onPress?.(code), title, description };
        };
        const tip = new engine.Popup({ className: "fn-tip", closeButton: false, closeOnClick: false, offset: 16, maxWidth: "280px" });
        let lit: Target | null = null;
        const light = (next: Target | null, e?: MapMouseEvent) => {
          if (lit?.source !== next?.source || lit?.id !== next?.id) {
            if (lit) m.setFeatureState({ source: lit.source, id: lit.id }, { hover: false });
            if (next) m.setFeatureState({ source: next.source, id: next.id }, { hover: true });
            m.getCanvas().style.cursor = next ? "pointer" : "";
            tip.remove();
            if (next?.title) tip.setDOMContent(linesOf(next.title, next.description)).addTo(m);
            lit = next;
          }
          if (next?.title && e) tip.setLngLat(e.lngLat);
        };
        let hover = 0;
        m.on("mousemove", (e) => {
          cancelAnimationFrame(hover);
          hover = requestAnimationFrame(() => {
            if (!dead && !m.isMoving()) light(under(e), e);
          });
        });
        m.on("mouseout", () => {
          cancelAnimationFrame(hover);
          light(null);
        });
        m.on("movestart", () => light(null));
        m.on("click", (e) => (under(e)?.press ?? handlers.current.onPress)?.(eventAt(e.lngLat)));
        m.on("contextmenu", (e) => handlers.current.onLongPress?.(eventAt(e.lngLat)));

        m.on("zoom", () => {
          if (m.terrain) m.terrain.exaggeration = reliefAt(m.getZoom());
        });
        m.on("moveend", (e) => {
          const { flight } = e as unknown as { flight?: Flight };
          // The ground met on arrival moves the camera: bring the place back to the middle.
          if (flight) {
            const seen = m.project(flight.center);
            const { clientWidth, clientHeight } = m.getContainer();
            const { left = 0, bottom = 0, top = 0 } = m.getPadding();
            if (Math.hypot(seen.x - (clientWidth + left) / 2, seen.y - (clientHeight + top - bottom) / 2) > 12) {
              m.easeTo({ ...flight, ...GROUND, duration: still() ? 0 : 350 });
              return;
            }
          }
          handlers.current.onRegionChangeComplete?.(regionOf(m));
        });
        m.on("rotate", () => setBearing(m.getBearing()));
        m.on("pitch", () => setTilted(m.getPitch() > 8));
        m.getCanvas().addEventListener("webglcontextlost", () => {
          if (!dead) handlers.current.onFail();
        });
        m.once("style.load", () => {
          if (dead) return;
          paint(m, live.current.look);
          m.setTerrain({ source: "ground", exaggeration: reliefAt(zoom) });
          m.easeTo({ ...GROUND, pitch: tiltAt(zoom), duration: still() ? 0 : DRAW_MS });
          setGl({ map: m, engine, put, provinces });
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

  useImperativeHandle(
    handle,
    () => ({
      animateToRegion: (r: Region, _ms?: number, beside = false) => {
        if (!map) return;
        const { clientWidth, clientHeight } = map.getContainer();
        const wide = clientWidth >= 700;
        const left = beside && wide ? CARD : 0;
        const top = beside && wide ? BARS.top : 0;
        const bottom = !beside ? 0 : wide ? BARS.bottom : Math.round(clientHeight * 0.55);
        // A place fills what the card and the bars leave; the whole country keeps some air.
        const zoom = zoomOf(r, clientWidth - left, clientHeight - top - bottom) - (beside && wide ? 0 : MARGIN);
        const pitch = live.current.tilted ? tiltAt(zoom) : 0;
        const flight: Flight = { center: at(r), zoom, pitch };
        const padding = { left, top, right: 0, bottom };
        map.flyTo({ ...GROUND, ...flight, padding, duration: still() ? 0 : 1600, curve: 1.3 }, { flight });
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
      reveal: (spot, beside = false) => {
        if (!map) return;
        const seen = map.project(at(spot));
        const { clientWidth, clientHeight } = map.getContainer();
        const wide = clientWidth >= 700;
        const left = beside && wide ? CARD : 0;
        const bottom = beside && !wide ? Math.round(clientHeight * 0.55) : 0;
        if (seen.x > left + 50 && seen.x < clientWidth - 70 && seen.y > 90 && seen.y < clientHeight - bottom - 50) return;
        map.easeTo({ ...GROUND, center: at(spot), padding: { left, top: 0, right: 0, bottom }, duration: still() ? 0 : 700 });
      },
      camera: () =>
        map ? { center: map.getCenter().toArray() as [number, number], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), padding: { left: 0, right: 0, top: 0, bottom: 0, ...map.getPadding() } } : null,
      backTo: (camera) => map?.flyTo({ ...GROUND, ...camera, duration: still() ? 0 : 1100, curve: 1.3 }),
    }),
    [map],
  );

  const ease = (to: { pitch?: number; bearing?: number }, live_ = false) =>
    map?.easeTo({ ...GROUND, ...to, duration: still() || live_ ? 0 : 500 });

  return (
    <View style={[style as object, { backgroundColor: look === "standard" ? "#EDF0E0" : "#12301C", overflow: "hidden" }]} testID={testID}>
      <div ref={host} className="fn-gl" style={{ position: "absolute", inset: 0 }} />
      <GlContext.Provider value={gl}>
        {gl ? children : null}
        {gl ? <Readout gl={gl} /> : null}
      </GlContext.Provider>
      {map ? (
        <div className={map.getContainer().clientWidth < 700 ? "fn-small" : undefined}>
          <ViewDeck
            tilted={tilted}
            onTilt={() => ease({ pitch: tilted ? 0 : tiltAt(map.getZoom()), ...(tilted ? { bearing: 0 } : {}) })}
            bearing={bearing}
            onBearing={(b, dragged) => ease({ bearing: b }, dragged)}
            onZoom={(by) => (by > 0 ? map.zoomIn(GROUND) : map.zoomOut(GROUND))}
          />
        </div>
      ) : null}
    </View>
  );
}

const spanOf = (ring: [number, number][]) => {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
};

function linesOf(...texts: (string | undefined)[]): HTMLElement {
  const box = document.createElement("div");
  texts.filter(Boolean).forEach((text, i) => {
    const row = document.createElement(i ? "div" : "strong");
    row.textContent = text as string;
    box.appendChild(row);
  });
  return box;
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
        const height = raised == null ? null : Math.round(raised / (map.terrain?.exaggeration ?? 1));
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
  const { clientWidth } = map.getContainer();
  // The bar of the filters stands on the same line.
  if (clientWidth < 1040) return null;
  return (
    <div className="fn-read">
      {spot && clientWidth > 1300 ? <span>{spot}</span> : null}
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
  const { coordinate, title, description, pinColor, badge, parts, raised, tag, selected, zIndex, holds } = props;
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
      if (holds) node.appendChild(Object.assign(document.createElement("i"), { className: "fn-holds" }));
    } else {
      node.className = raised ? "fn-flag" : "fn-pin";
      node.style.setProperty("--c", PIN[pinColor ?? ""] ?? pinColor ?? "#C0392B");
      if (raised) node.appendChild(Object.assign(document.createElement("i"), { className: "fn-head" }));
      if (tag && !raised) {
        node.classList.add("fn-tagged");
        node.textContent = tag;
      }
      if (selected) node.classList.add("fn-chosen");
    }
    node.style.zIndex = String(zIndex ?? 1);
    const marker: GlMarker = new engine.Marker({ element: node, anchor: raised ? "bottom" : tag ? "top" : "center", offset: tag && !raised ? [0, 6] : [0, 0], opacityWhenCovered: "0.35" }).setLngLat(at(coordinate)).addTo(map);
    node.setAttribute("aria-label", [title, description].filter(Boolean).join(", ") || String(badge ?? ""));
    const stop = (e: Event) => e.stopPropagation();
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
    // Two quick presses on a number must not zoom the map under it.
    node.addEventListener("dblclick", stop);
    node.addEventListener("keydown", key);
    if (press.current) {
      node.tabIndex = 0;
      node.setAttribute("role", "button");
    } else {
      node.setAttribute("role", "img");
    }
    const tip =
      title || description
        ? new engine.Popup({ className: "fn-tip", closeButton: false, closeOnClick: false, offset: raised ? 46 : badge ? 34 : 18, maxWidth: "300px" })
        : null;
    if (tip) {
      tip.setDOMContent(linesOf(title, description)).setLngLat(at(coordinate));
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
  }, [gl, coordinate.latitude, coordinate.longitude, title, description, pinColor, badge, rim, raised, tag, selected, zIndex, holds]);
  return null;
}

let nextShape = 1;

function useShape(build: () => Pick<Shape, "rings" | "line">, props: PathProps, deps: unknown[]) {
  const gl = useGl();
  const id = useRef(0);
  if (!id.current) id.current = nextShape++;
  const latest = useRef(props.onPress);
  latest.current = props.onPress;
  const { strokeColor, fillColor, strokeWidth, zIndex, title, description } = props;
  const pressable = Boolean(props.onPress);
  useEffect(() => {
    if (!gl) return undefined;
    gl.put(id.current, {
      ...build(),
      stroke: strokeColor ?? "#3B5A1E",
      fill: fillColor ?? "rgba(0,0,0,0)",
      width: strokeWidth ?? 1.5,
      z: zIndex ?? 1,
      title,
      description,
      press: pressable ? (e) => latest.current?.(e) : undefined,
    });
    return () => gl.put(id.current, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, strokeColor, fillColor, strokeWidth, zIndex, title, description, pressable, ...deps]);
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

export function GlUrlTile(props: { urlTemplate: string; maximumZ?: number; zIndex?: number; opacity?: number; hue?: number }) {
  const gl = useGl();
  const { urlTemplate, maximumZ, opacity, hue } = props;
  useEffect(() => {
    if (!gl) return undefined;
    const { map } = gl;
    const id = `tiles-${nextTiles++}`;
    map.addSource(id, { type: "raster", tiles: [urlTemplate], tileSize: 256, maxzoom: maximumZ ?? 19 });
    map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": opacity ?? 1, "raster-hue-rotate": hue ?? 0, "raster-saturation": 0.35 } }, SLOT);
    return () => {
      if (!map.getLayer(id)) return;
      map.removeLayer(id);
      map.removeSource(id);
    };
  }, [gl, urlTemplate, maximumZ, opacity, hue]);
  return null;
}

/** The nine provinces drawn in light, the neighbouring countries veiled; each one answers the pointer. */
export function GlFrame(props: ProvinceArea) {
  const gl = useGl();
  const { active } = props;
  useEffect(() => {
    if (gl) gl.provinces.current = props;
  });
  useEffect(() => {
    if (!gl) return undefined;
    const show = (on: boolean) =>
      FRAME_LAYERS.forEach((id) => gl.map.getLayer(id) && gl.map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(true);
    return () => {
      gl.provinces.current = null;
      if (gl.map.style) show(false);
    };
  }, [gl]);
  useEffect(() => {
    if (!gl || !active) return undefined;
    gl.map.setFeatureState({ source: "provinces", id: active }, { active: true });
    return () => {
      if (gl.map.style) gl.map.setFeatureState({ source: "provinces", id: active }, { active: false });
    };
  }, [gl, active]);
  return null;
}

/** Trees of the view in volume, once close to the ground. */
export function GlStand({ stems }: { stems: Stem[] }) {
  const gl = useGl();
  useEffect(() => {
    if (!gl) return undefined;
    const { map } = gl;
    let drawn = false;
    const draw = () => {
      const zoom = map.getZoom();
      if (zoom < TREES_FROM && !drawn) return;
      const box = map.getBounds();
      const seen = zoom < TREES_FROM ? [] : stems.filter((s) => box.contains([s.longitude, s.latitude])).slice(0, 1500);
      drawn = seen.length > 0;
      (map.getSource("trees") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: standOf(seen, zoom) });
    };
    draw();
    map.on("moveend", draw);
    return () => {
      map.off("moveend", draw);
    };
  }, [gl, stems]);
  return null;
}

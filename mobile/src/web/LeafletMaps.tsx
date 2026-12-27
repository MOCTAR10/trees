/**
 * Web stand-in for `react-native-maps` (which has no web build), on Leaflet.
 * metro.config.js resolves `react-native-maps` to this file for the web only;
 * the phone keeps the native map. Covers what the screens use: MapView
 * (initialRegion, mapType, onPress, onLongPress, onRegionChangeComplete,
 * ref.animateToRegion / fitToCoordinates), Marker, Polygon, Polyline, Circle,
 * UrlTile; Callout renders nothing.
 */
import L from "leaflet";
import React, { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { View } from "react-native";

require("leaflet/dist/leaflet.css");

/** Leaflet's own controls in the colours of the app, and a calmer street map. */
const STYLE = `
.leaflet-container { font-family: AtkinsonHyperlegible_400Regular, sans-serif; background: #E3E8DA; }
.fn-plan { filter: saturate(0.62) sepia(0.08) brightness(1.02); }
.leaflet-touch .leaflet-bar, .leaflet-bar { border: 1px solid #D9DECB; border-radius: 10px; overflow: hidden; box-shadow: 0 4px 14px rgba(18,48,28,0.16); }
.leaflet-touch .leaflet-bar a, .leaflet-bar a { width: 40px; height: 40px; line-height: 40px; color: #1E4429; border-bottom-color: #D9DECB; }
.leaflet-bar a:hover, .leaflet-bar a:focus { background: #E8ECD9; color: #1E4429; }
.leaflet-container .leaflet-control-attribution { background: rgba(255,255,255,0.82); color: #5C6650; padding: 2px 8px; border-top-left-radius: 8px; }
.leaflet-container .leaflet-control-attribution a { color: #4F5F2A; }
.leaflet-tooltip { background: #12301C; color: #fff; border: 0; border-radius: 8px; padding: 8px 12px; font-size: 13px; line-height: 18px; box-shadow: 0 6px 18px rgba(18,48,28,0.28); }
.leaflet-tooltip-left::before { border-left-color: #12301C; }
.leaflet-tooltip-right::before { border-right-color: #12301C; }
.leaflet-tooltip-top::before { border-top-color: #12301C; }
.leaflet-tooltip-bottom::before { border-bottom-color: #12301C; }
.fn-cluster { display: flex; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 50%; background: #1E4429; border: 2px solid #D9B44A; color: #fff; font: 700 15px BarlowSemiCondensed_700Bold, sans-serif; box-shadow: 0 0 0 5px rgba(30,68,41,0.2), 0 4px 12px rgba(18,48,28,0.35); }
`;

function dress() {
  if (document.getElementById("fn-map-style")) return;
  const tag = document.createElement("style");
  tag.id = "fn-map-style";
  tag.textContent = STYLE;
  document.head.appendChild(tag);
}

type LatLng = { latitude: number; longitude: number };
type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };
type PressEvent = { nativeEvent: { coordinate: LatLng } };

const MapContext = createContext<L.Map | null>(null);

const BASE: Record<string, { url: string; attribution: string; labels?: string; className?: string }> = {
  standard: {
    className: "fn-plan",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagerie © Esri",
  },
  hybrid: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    labels: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagerie © Esri",
  },
};

const toLatLng = (c: LatLng): L.LatLngTuple => [c.latitude, c.longitude];
const fromLatLng = (p: L.LatLng): LatLng => ({ latitude: p.lat, longitude: p.lng });
const zoomFor = (r: Region) => Math.max(1, Math.min(18, Math.round(Math.log2(360 / Math.max(r.longitudeDelta, 1e-4)))));

/** Closest zoom showing the whole region in this window. */
function zoomIn(map: L.Map, r: Region): number {
  const { x, y } = map.getSize();
  if (!x || !y) return zoomFor(r);
  const lat = r.latitudeDelta / 2;
  const lon = r.longitudeDelta / 2;
  const box = L.latLngBounds([r.latitude - lat, r.longitude - lon], [r.latitude + lat, r.longitude + lon]);
  return Math.max(1, Math.min(18, map.getBoundsZoom(box)));
}

function regionOf(map: L.Map): Region {
  const b = map.getBounds();
  const c = map.getCenter();
  return {
    latitude: c.lat,
    longitude: c.lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
    longitudeDelta: Math.abs(b.getEast() - b.getWest()),
  };
}

type MapViewProps = {
  style?: unknown;
  initialRegion?: Region;
  region?: Region;
  mapType?: string;
  onPress?: (e: PressEvent) => void;
  onLongPress?: (e: PressEvent) => void;
  onRegionChangeComplete?: (r: Region) => void;
  testID?: string;
  children?: React.ReactNode;
};

export type MapViewHandle = {
  animateToRegion: (r: Region, duration?: number) => void;
  fitToCoordinates: (coords: LatLng[], opts?: { edgePadding?: { top?: number; right?: number; bottom?: number; left?: number } }) => void;
};

const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(props, ref) {
  const { style, initialRegion, region, mapType = "standard", onPress, onLongPress, onRegionChangeComplete, testID, children } = props;
  const host = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const handlers = useRef({ onPress, onLongPress, onRegionChangeComplete });
  handlers.current = { onPress, onLongPress, onRegionChangeComplete };

  useEffect(() => {
    if (!host.current) return undefined;
    const start = region ?? initialRegion ?? { latitude: -0.8, longitude: 11.6, latitudeDelta: 6, longitudeDelta: 6 };
    dress();
    const m = L.map(host.current, { zoomControl: false, attributionControl: true });
    m.attributionControl.setPrefix("Leaflet");
    L.control.zoom({ position: host.current.clientWidth < 700 ? "topleft" : "bottomright", zoomInTitle: "Agrandir", zoomOutTitle: "Réduire" }).addTo(m);
    m.setView(toLatLng(start), zoomIn(m, start));
    m.on("click", (e: L.LeafletMouseEvent) => handlers.current.onPress?.({ nativeEvent: { coordinate: fromLatLng(e.latlng) } }));
    m.on("contextmenu", (e: L.LeafletMouseEvent) =>
      handlers.current.onLongPress?.({ nativeEvent: { coordinate: fromLatLng(e.latlng) } }),
    );
    m.on("moveend", () => handlers.current.onRegionChangeComplete?.(regionOf(m)));
    setMap(m);
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(host.current);
    return () => {
      resize.disconnect();
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map) return undefined;
    const base = BASE[mapType] ?? BASE.standard;
    const layers = [L.tileLayer(base.url, { attribution: base.attribution, maxZoom: 19, className: base.className })];
    if (base.labels) layers.push(L.tileLayer(base.labels, { maxZoom: 19 }));
    layers.forEach((l) => l.addTo(map).bringToBack());
    return () => layers.forEach((l) => l.remove());
  }, [map, mapType]);

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion: (r: Region) => map?.flyTo(toLatLng(r), zoomIn(map, r), { duration: 0.6 }),
      fitToCoordinates: (coords: LatLng[], opts) => {
        if (!map || coords.length === 0) return;
        const p = opts?.edgePadding ?? {};
        map.fitBounds(L.latLngBounds(coords.map(toLatLng)), {
          paddingTopLeft: [p.left ?? 20, p.top ?? 20],
          paddingBottomRight: [p.right ?? 20, p.bottom ?? 20],
        });
      },
    }),
    [map],
  );

  return (
    <View style={style as never} testID={testID}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <MapContext.Provider value={map}>{map ? children : null}</MapContext.Provider>
    </View>
  );
});

/** Adds a Leaflet layer while mounted and rebuilds it when its inputs change. */
export function useLayer(build: (map: L.Map) => L.Layer | null, deps: unknown[]) {
  const map = useContext(MapContext);
  useEffect(() => {
    if (!map) return undefined;
    const layer = build(map);
    layer?.addTo(map);
    return () => {
      layer?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ...deps]);
}

type OnPress = ((e: PressEvent) => void) | undefined;

/** The latest press handler behind a stable one, so a new closure never redraws the layer. */
function usePress(onPress: OnPress): OnPress {
  const latest = useRef(onPress);
  latest.current = onPress;
  const stable = useRef((e: PressEvent) => latest.current?.(e));
  return onPress ? stable.current : undefined;
}

const PIN: Record<string, string> = { red: "#C0392B", green: "#2E7D32", blue: "#1F6FB2", orange: "#E67E22", gold: "#D4A017" };

/** Built from nodes: names come from the register and must never be read as HTML. */
function tooltip(...lines: (string | undefined)[]): HTMLElement {
  const box = document.createElement("div");
  lines.filter(Boolean).forEach((text, i) => {
    const row = document.createElement(i ? "div" : "strong");
    row.textContent = text as string;
    box.appendChild(row);
  });
  return box;
}

export function Marker(props: {
  coordinate: LatLng;
  title?: string;
  description?: string;
  pinColor?: string;
  onPress?: (e: PressEvent) => void;
  zIndex?: number;
  /** Number of places gathered under one mark. */
  badge?: number;
  children?: React.ReactNode;
  [key: string]: unknown;
}) {
  const { coordinate, title, description, pinColor, zIndex, badge } = props;
  const onPress = usePress(props.onPress);
  useLayer(() => {
    if (badge) {
      const size = badge > 99 ? 48 : badge > 9 ? 42 : 36;
      const icon = L.divIcon({ className: "fn-cluster", html: String(Number(badge)), iconSize: [size, size] });
      const group = L.marker(toLatLng(coordinate), { icon, title });
      group.on("click", () => onPress?.({ nativeEvent: { coordinate } }));
      return group;
    }
    const color = PIN[pinColor ?? ""] ?? pinColor ?? "#C0392B";
    const m = L.circleMarker(toLatLng(coordinate), {
      radius: 8,
      color: "#ffffff",
      weight: 2,
      fillColor: color,
      fillOpacity: 1,
      pane: zIndex && zIndex > 3 ? "markerPane" : "overlayPane",
    });
    if (title || description) m.bindTooltip(tooltip(title, description));
    m.on("click", (e: L.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(e);
      onPress?.({ nativeEvent: { coordinate } });
    });
    return m;
  }, [coordinate.latitude, coordinate.longitude, title, description, pinColor, onPress, badge]);
  return null;
}

function pathOptions(p: { strokeColor?: string; fillColor?: string; strokeWidth?: number; lineDashPattern?: number[] }): L.PathOptions {
  return {
    color: p.strokeColor ?? "#3B5A1E",
    weight: p.strokeWidth ?? 1.5,
    fillColor: p.fillColor ?? "transparent",
    fillOpacity: 1,
    dashArray: p.lineDashPattern?.join(" "),
  };
}

type PathProps = {
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
  onPress?: (e: PressEvent) => void;
  zIndex?: number;
  [key: string]: unknown;
};

function clickable(layer: L.Path, onPress?: (e: PressEvent) => void) {
  if (!onPress) return layer;
  layer.on("click", (e: L.LeafletMouseEvent) => {
    L.DomEvent.stopPropagation(e);
    onPress({ nativeEvent: { coordinate: fromLatLng(e.latlng) } });
  });
  return layer;
}

export function Polygon(props: PathProps & { coordinates: LatLng[]; holes?: LatLng[][] }) {
  const { coordinates, holes } = props;
  const onPress = usePress(props.onPress);
  useLayer(
    () =>
      clickable(
        L.polygon([coordinates.map(toLatLng), ...(holes ?? []).map((h) => h.map(toLatLng))], pathOptions(props)),
        onPress,
      ),
    [coordinates, holes, props.strokeColor, props.fillColor, props.strokeWidth, onPress],
  );
  return null;
}

export function Polyline(props: PathProps & { coordinates: LatLng[] }) {
  const { coordinates } = props;
  const onPress = usePress(props.onPress);
  useLayer(() => clickable(L.polyline(coordinates.map(toLatLng), pathOptions(props)), onPress), [
    coordinates,
    props.strokeColor,
    props.strokeWidth,
    onPress,
  ]);
  return null;
}

export function Circle(props: PathProps & { center: LatLng; radius: number }) {
  const { center, radius } = props;
  const onPress = usePress(props.onPress);
  useLayer(() => clickable(L.circle(toLatLng(center), { radius, ...pathOptions(props) }), onPress), [
    center.latitude,
    center.longitude,
    radius,
    props.strokeColor,
    props.fillColor,
    onPress,
  ]);
  return null;
}

export function UrlTile(props: { urlTemplate: string; maximumZ?: number; zIndex?: number; opacity?: number }) {
  const { urlTemplate, maximumZ, zIndex, opacity } = props;
  useLayer(
    () => L.tileLayer(urlTemplate, { maxNativeZoom: maximumZ ?? 19, maxZoom: 19, zIndex: (zIndex ?? 1) + 10, opacity: opacity ?? 1 }),
    [urlTemplate, maximumZ, zIndex, opacity],
  );
  return null;
}

export function Callout() {
  return null;
}

export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = undefined;
export default MapView;

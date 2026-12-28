/**
 * Flat map of the browser, on Leaflet: used by `WebMaps` when WebGL is missing or fails.
 * Covers what the screens use: MapView (initialRegion, mapType, onPress, onLongPress, onRegionChangeComplete,
 * ref.animateToRegion / fitToCoordinates), Marker, Polygon, Polyline, Circle, UrlTile.
 */
import L from "leaflet";
import React, { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { View } from "react-native";

import type { LatLng, MapViewHandle, MapViewProps, MarkerProps, OnPress, PathProps, PressEvent, Region } from "./mapTypes";

require("leaflet/dist/leaflet.css");

/** Leaflet's own controls in the colours of the app, and a calmer street map. */
const STYLE = `
.leaflet-container { font-family: AtkinsonHyperlegible_400Regular, sans-serif; background: #E3E8DA; }
.fn-site { pointer-events: none !important; }
.fn-site span { pointer-events: auto; cursor: pointer; position: absolute; left: 1px; top: 1px; width: 16px; height: 16px; box-sizing: border-box; border: 2px solid #fff; border-radius: 3px; transform: rotate(45deg); }
.fn-site span::after { content: ""; position: absolute; inset: -9px; }
.fn-holds { position: absolute; right: -4px; top: -4px; width: 13px; height: 13px; box-sizing: border-box; border: 2px solid #fff; border-radius: 3px; background: #C99A1E; transform: rotate(45deg); }
.fn-site i { position: absolute; left: 8px; top: 20px; width: 2px; height: 20px; background: #fff; }
.fn-number span { display: flex; align-items: center; justify-content: center; height: 24px; border-radius: 12px; border: 2px solid #fff; box-sizing: border-box; color: #fff; font: 700 13px BarlowSemiCondensed_700Bold, sans-serif; }
.fn-number-on span { border-color: #E3C66A; box-shadow: 0 0 0 5px rgba(227,198,106,0.55); }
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
    if (host.current.clientWidth >= 700) L.control.zoom({ position: "bottomright", zoomInTitle: "Agrandir", zoomOutTitle: "Réduire" }).addTo(m);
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
      animateToRegion: (r: Region, _ms?: number, beside = false) => {
        if (!map) return;
        if (!beside) {
          map.flyTo(toLatLng(r), zoomIn(map, r), { duration: 0.6 });
          return;
        }
        const { x, y } = map.getSize();
        const [lat, lon] = [r.latitudeDelta / 2, r.longitudeDelta / 2];
        map.flyToBounds([[r.latitude - lat, r.longitude - lon], [r.latitude + lat, r.longitude + lon]], {
          duration: 0.6,
          paddingTopLeft: [x >= 700 ? 372 : 0, x >= 700 ? 60 : 0],
          paddingBottomRight: [0, x >= 700 ? 112 : y * 0.55],
        });
      },
      reveal: (spot: LatLng, beside = false) => {
        if (!map) return;
        const { x, y } = map.getSize();
        const wide = x >= 700;
        map.panInside(toLatLng(spot), {
          paddingTopLeft: [beside && wide ? 420 : 50, 90],
          paddingBottomRight: [70, beside && !wide ? y * 0.55 + 50 : 50],
        });
      },
      camera: () => {
        if (!map) return null;
        const c = map.getCenter();
        return { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: 0, bearing: 0, padding: { left: 0, right: 0, top: 0, bottom: 0 } };
      },
      backTo: (camera) => map?.flyTo([camera.center[1], camera.center[0]], camera.zoom, { duration: 0.6 }),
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

export function Marker(props: MarkerProps) {
  const { coordinate, title, description, pinColor, zIndex, badge, tag, selected, raised, holds } = props;
  const onPress = usePress(props.onPress);
  useLayer(() => {
    if (badge) {
      const size = badge > 99 ? 48 : badge > 9 ? 42 : 36;
      const icon = L.divIcon({ className: "fn-cluster", html: `${Number(badge)}${holds ? '<i class="fn-holds"></i>' : ""}`, iconSize: [size, size] });
      const group = L.marker(toLatLng(coordinate), { icon, title });
      group.on("click", () => onPress?.({ nativeEvent: { coordinate } }));
      return group;
    }
    const color = PIN[pinColor ?? ""] ?? pinColor ?? "#C0392B";
    if (raised) {
      const icon = L.divIcon({ className: "fn-site", html: `<span style="background:${/^#[0-9a-f]{3,8}$/i.test(pinColor ?? "") ? pinColor : "#C99A1E"}"></span><i></i>`, iconSize: [18, 40], iconAnchor: [9, 40] });
      const site = L.marker(toLatLng(coordinate), { icon, zIndexOffset: 500 });
      if (title || description) site.bindTooltip(tooltip(title, description));
      site.on("click", () => onPress?.({ nativeEvent: { coordinate } }));
      return site;
    }
    if (tag) {
      const name = document.createElement("span");
      name.textContent = tag;
      name.style.background = color;
      const icon = L.divIcon({ className: selected ? "fn-number fn-number-on" : "fn-number", html: name, iconSize: [30, 24] });
      const number = L.marker(toLatLng(coordinate), { icon, zIndexOffset: selected ? 1000 : 0 });
      if (title || description) number.bindTooltip(tooltip(title, description));
      number.on("click", () => onPress?.({ nativeEvent: { coordinate } }));
      return number;
    }
    const m = L.circleMarker(toLatLng(coordinate), {
      radius: selected ? 11 : 8,
      color: selected ? "#E3C66A" : "#ffffff",
      weight: selected ? 4 : 2,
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
  }, [coordinate.latitude, coordinate.longitude, title, description, pinColor, onPress, badge, tag, selected, raised, holds]);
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

export default MapView;

/**
 * Web stand-in for `react-native-maps` (metro.config.js resolves it here): the relief map (MapLibre, WebGL)
 * when the browser can draw it, the flat Leaflet map otherwise or if the first one fails.
 */
import React, { forwardRef, useState } from "react";

import GlMapView, { GlCircle, GlMarkerMark, GlPolygon, GlPolyline, GlUrlTile, useGl } from "./GlMaps";
import { hasGl } from "./glSupport";
import FlatMapView, { Circle as FlatCircle, Marker as FlatMarker, Polygon as FlatPolygon, Polyline as FlatPolyline, UrlTile as FlatUrlTile } from "./LeafletMaps";
import type { MapViewHandle, MapViewProps } from "./mapTypes";

const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(props, ref) {
  const [relief, setRelief] = useState(hasGl);
  return relief ? <GlMapView {...props} handle={ref} onFail={() => setRelief(false)} /> : <FlatMapView {...props} ref={ref} />;
});

function either<P extends object>(Relief: React.ComponentType<P>, Flat: React.ComponentType<P>) {
  return function Either(props: P) {
    return useGl() ? <Relief {...props} /> : <Flat {...props} />;
  };
}

export const Marker = either(GlMarkerMark, FlatMarker);
export const Polygon = either(GlPolygon, FlatPolygon);
export const Polyline = either(GlPolyline, FlatPolyline);
export const Circle = either(GlCircle, FlatCircle);
export const UrlTile = either(GlUrlTile, FlatUrlTile);
export function Callout() {
  return null;
}
export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = undefined;
export default MapView;

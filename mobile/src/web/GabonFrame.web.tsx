import L from "leaflet";
import React from "react";

import { GABON_AND_SEA, PROVINCE_RINGS } from "../data/gabonProvinces";
import { GlFrame, ProvinceArea, useGl } from "./GlMaps";
import { useLayer } from "./LeafletMaps";

const WORLD: L.LatLngTuple[] = [
  [-85, -180],
  [-85, 180],
  [85, 180],
  [85, -180],
];

const ringOf = (flat: number[]): L.LatLngTuple[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i + 1] / 1000, flat[2 * i] / 1000]);

/** Outlines of the nine provinces, the neighbouring countries veiled. */
export default function GabonFrame(props: ProvinceArea) {
  return useGl() ? <GlFrame {...props} /> : <FlatFrame {...props} />;
}

function FlatFrame({ onPress, describe }: ProvinceArea) {
  const latest = React.useRef({ onPress, describe });
  latest.current = { onPress, describe };
  useLayer((map) => {
    const rings = Object.values(PROVINCE_RINGS).map(ringOf);
    return L.layerGroup([
      L.polygon([WORLD, ringOf(GABON_AND_SEA)], { stroke: false, fillColor: "#F5F6F0", fillOpacity: 0.62, interactive: false }),
      L.polygon(
        rings.map((r) => [r]),
        { fill: false, color: "#1E4429", weight: 1.4, opacity: 0.75, interactive: false, attribution: "Provinces : geoBoundaries, CC BY-SA 3.0" },
      ),
      ...Object.entries(PROVINCE_RINGS).map(([code, ring]) => {
        const area = L.polygon(ringOf(ring), { stroke: false, fillColor: "#C99A1E", fillOpacity: 0, interactive: true });
        area.on("mouseover", () => latest.current.onPress && map.getZoom() < 9 && area.setStyle({ fillOpacity: 0.18 }));
        area.on("mouseout", () => area.setStyle({ fillOpacity: 0 }));
        area.on("click", (e) => {
          if (!latest.current.onPress || map.getZoom() >= 9) return;
          L.DomEvent.stopPropagation(e);
          latest.current.onPress(code);
        });
        area.on("add", () => area.bringToBack());
        return area;
      }),
    ]);
  }, []);
  return null;
}

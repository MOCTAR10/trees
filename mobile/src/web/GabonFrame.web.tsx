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
  return useGl() ? <GlFrame {...props} /> : <FlatFrame />;
}

function FlatFrame() {
  useLayer(() => {
    const rings = Object.values(PROVINCE_RINGS).map(ringOf);
    return L.layerGroup([
      L.polygon([WORLD, ringOf(GABON_AND_SEA)], { stroke: false, fillColor: "#F5F6F0", fillOpacity: 0.62, interactive: false }),
      L.polygon(
        rings.map((r) => [r]),
        { fill: false, color: "#1E4429", weight: 1.4, opacity: 0.75, interactive: false, attribution: "Provinces : geoBoundaries, CC BY-SA 3.0" },
      ),
    ]);
  }, []);
  return null;
}

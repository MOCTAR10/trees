import React from "react";

import { GlStand, useGl } from "./GlMaps";
import type { Stem } from "./glStyle";

/** Trees in volume: relief map only, the flat one keeps its marks. */
export default function TreeStand({ stems }: { stems: Stem[] }) {
  return useGl() ? <GlStand stems={stems} /> : null;
}

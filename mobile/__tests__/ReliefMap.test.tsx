import fs from "fs";
import path from "path";

import { circleRing, FRAME_LAYERS, layersFor, Look, positionFr, rimOf, scaleOf, SLOT, styleFor, viewOf, zoomOf } from "../src/web/glStyle";
import { clusterPoints } from "../src/utils/mapMath";

const root = path.resolve(__dirname, "..");
const LOOKS: Look[] = ["terrain", "standard", "satellite", "hybrid"];

test("the worker served to the browser is the one of the installed library", () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "node_modules/maplibre-gl/package.json"), "utf8"));
  const ours = path.join(root, `public/maplibre-worker-${version}.js`);
  expect(fs.existsSync(ours)).toBe(true);
  expect(fs.readFileSync(ours).equals(fs.readFileSync(path.join(root, "node_modules/maplibre-gl/dist/maplibre-gl-csp-worker.js")))).toBe(true);
  expect(fs.readFileSync(path.join(root, "src/web/GlMaps.tsx"), "utf8")).toContain(`maplibre-worker-${version}.js`);
});

test("every look has the same layers and the same paints, so one can replace another", () => {
  const shape = (look: Look) => layersFor(look).map((l) => [l.id, Object.keys(l.paint ?? {}), Object.keys(l.layout ?? {}).sort()]);
  LOOKS.forEach((look) => expect(shape(look)).toEqual(shape("terrain")));
  const ids = layersFor("terrain").map((l) => l.id);
  expect(ids).toEqual(expect.arrayContaining([...FRAME_LAYERS, SLOT]));
  expect(ids.indexOf(SLOT)).toBeLessThan(ids.indexOf("shape-fill"));
});

test("the credits of the relief, the provinces and the images stay on the map", () => {
  const credits = JSON.stringify(styleFor("terrain").sources);
  ["Mapzen", "geoBoundaries, CC BY-SA 3.0", "© Esri"].forEach((name) => expect(credits).toContain(name));
});

test("a region chosen by its zoom is the one seen", () => {
  const gabon = { latitude: -0.8, longitude: 11.6, latitudeDelta: 6.4, longitudeDelta: 6.4 };
  const seen = viewOf({ lat: -0.8, lng: 11.6 }, zoomOf(gabon, 1000, 800), 1000, 800);
  expect(seen.latitudeDelta).toBeCloseTo(6.4, 1);
  expect(seen.longitudeDelta).toBeGreaterThan(6.4);
  const turned = viewOf({ lat: 0, lng: 0 }, 6, 1000, 500, 90);
  expect(turned.longitudeDelta).toBeCloseTo(viewOf({ lat: 0, lng: 0 }, 6, 500, 1000).longitudeDelta, 5);
});

test("position, scale and ring are written for a French reader", () => {
  expect(positionFr(-0.512, 11.42)).toBe("0,512° S · 11,420° E");
  expect(scaleOf(600)).toEqual({ label: "50 km", width: 50000 / 600 });
  expect(scaleOf(3).label).toBe("200 m");
  expect(rimOf([{ color: "#111111", n: 1 }, { color: "#222222", n: 0 }, { color: "#333333", n: 3 }])).toBe(
    "conic-gradient(#111111 0.0deg 90.0deg, #333333 90.0deg 360.0deg)",
  );
  const ring = circleRing({ latitude: 0, longitude: 11 }, 11132);
  expect(ring[0]).toEqual(ring[ring.length - 1]);
  expect(ring[0][0]).toBeCloseTo(11.1, 3);
});

test("two neighbours on either side of a grid line make one group, without losing a tree", () => {
  const region = { latitude: 0, longitude: 0, latitudeDelta: 8, longitudeDelta: 8 };
  const points = [0.99, 1.01, 3.5].map((longitude) => ({ latitude: 0.5, longitude, item: longitude }));
  const groups = clusterPoints(points, region, 8);
  expect(groups.map((g) => g.items.length)).toEqual([2, 1]);
  expect(groups[0].longitude).toBeCloseTo(1, 5);
});

import fs from "fs";
import path from "path";

import { circleRing, FRAME_LAYERS, layersFor, Look, positionFr, reliefAt, rimOf, scaleOf, SLOT, standOf, styleFor, viewOf, zoomOf } from "../src/web/glStyle";
import { clusterPoints } from "../src/utils/mapMath";
import { mainGroup, provinceAt } from "../src/utils/places";
import { flattenSea } from "../src/web/heights";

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

describe("relief and trees of the map", () => {
  it("raises the relief more from afar, without a jump", () => {
    const steps = Array.from({ length: 40 }, (_, i) => reliefAt(4 + i * 0.35));
    expect(steps.every((v, i) => i === 0 || v <= steps[i - 1])).toBe(true);
    expect(reliefAt(6)).toBeGreaterThan(10);
    expect(reliefAt(18)).toBeLessThan(4);
  });

  it("brings the sea bed back to sea level and leaves the land untouched", () => {
    const pixels = new Uint8ClampedArray([120, 40, 9, 255, 129, 40, 9, 255]);
    expect(flattenSea(pixels)).toBe(true);
    expect([...pixels]).toEqual([128, 0, 0, 255, 129, 40, 9, 255]);
  });

  it("draws a crown for a standing tree, a stump and a log once felled", () => {
    const at = { latitude: -1, longitude: 13, color: "#6E8F3C" };
    const standing = standOf([{ ...at, standing: true }], 16);
    const felled = standOf([{ ...at, standing: false }], 16);
    const top = (blocks: typeof standing) => Math.max(...blocks.map((b) => b.properties.top));
    expect(felled).toHaveLength(2);
    expect(top(standing)).toBeGreaterThan(5 * top(felled));
  });

  it("finds the province of a point, none at sea", () => {
    expect(provinceAt(-1.63, 13.58)).toBe("GA-2");
    expect(provinceAt(0.39, 9.6)).toBe("GA-1");
    expect(provinceAt(-2, 7)).toBeNull();
  });

  it("does not widen the view for one tree placed far away", () => {
    const near = [0, 1, 2, 3].map((i) => ({ latitude: -0.7 + i * 0.002, longitude: 13.8 }));
    expect(mainGroup([...near, { latitude: -0.4, longitude: 14.2 }])).toEqual(near);
  });
});

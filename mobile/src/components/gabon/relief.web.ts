/**
 * Materials of the relief map: elevation, rivers and sea floor come from two
 * textures baked by `scripts/bake_relief.py`; the plots are drawn once on a
 * canvas laid over the provinces, whatever their height.
 */
import type * as Three from "three";

import { Point } from "./geometry";
import { Plot, PLOT_COLORS, PlotKind } from "./plots";

const NORMAL = require("../../../assets/relief/gabon-normal.webp");
const DATA = require("../../../assets/relief/gabon-data.webp");

/** Side of the square covered by the baked textures, in degrees, centred on the drawing plane. */
export const RELIEF_SPAN = 10;
/** Side of the square covered by the plots. */
const PLOT_SPAN = 6.6;
const PLOT_PIXELS = 2048;

export interface Relief {
  normal: Three.Texture;
  data: Three.Texture;
  plots: Three.CanvasTexture;
  paint: (plots: Plot[], shown: Record<PlotKind, boolean>, focus: Plot | null) => void;
  dispose: () => void;
}

export async function loadRelief(THREE: typeof Three, anisotropy: number): Promise<Relief> {
  const loader = new THREE.TextureLoader();
  const uri = (source: string | { uri: string }) => (typeof source === "string" ? source : source.uri);
  const [normal, data] = await Promise.all([loader.loadAsync(uri(NORMAL)), loader.loadAsync(uri(DATA))]);
  for (const texture of [normal, data]) {
    texture.repeat.set(1 / RELIEF_SPAN, 1 / RELIEF_SPAN);
    texture.offset.set(0.5, 0.5);
    texture.anisotropy = anisotropy;
  }
  const sheet = document.createElement("canvas");
  sheet.width = PLOT_PIXELS;
  sheet.height = PLOT_PIXELS;
  const plots = new THREE.CanvasTexture(sheet);
  plots.colorSpace = THREE.SRGBColorSpace;
  plots.anisotropy = anisotropy;
  return {
    normal,
    data,
    plots,
    paint: (list, shown, focus) => {
      const pen = sheet.getContext("2d");
      if (!pen) return;
      paintPlots(pen, list, shown, focus);
      plots.needsUpdate = true;
    },
    dispose: () => [normal, data, plots].forEach((texture) => texture.dispose()),
  };
}

function hatch(pen: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 16;
  tile.height = 16;
  const ink = tile.getContext("2d");
  if (!ink) return null;
  ink.strokeStyle = color;
  ink.lineWidth = 2.6;
  for (const shift of [-16, 0, 16]) {
    ink.beginPath();
    ink.moveTo(shift, 16);
    ink.lineTo(shift + 16, 0);
    ink.stroke();
  }
  return pen.createPattern(tile, "repeat");
}

const STROKE: Record<Plot["layer"], [width: number, alpha: number, fill: number]> = {
  park: [5, 0.9, 0.55],
  concession: [3, 0.6, 0.08],
  ufa: [7, 1, 0.5],
  aac: [2, 1, 0.9],
};

function paintPlots(pen: CanvasRenderingContext2D, plots: Plot[], shown: Record<PlotKind, boolean>, focus: Plot | null) {
  const scale = PLOT_PIXELS / PLOT_SPAN;
  const at = ([x, y]: Point): Point => [(x + PLOT_SPAN / 2) * scale, (PLOT_SPAN / 2 - y) * scale];
  pen.clearRect(0, 0, PLOT_PIXELS, PLOT_PIXELS);
  pen.lineJoin = "round";
  const lines = hatch(pen, PLOT_COLORS.parks);
  for (const plot of plots) {
    if (!shown[plot.kind]) continue;
    const on = plot === focus;
    const [width, alpha, fill] = STROKE[plot.layer];
    const path = new Path2D();
    for (const ring of plot.rings) {
      ring.forEach((point, i) => (i ? path.lineTo(...at(point)) : path.moveTo(...at(point))));
      path.closePath();
    }
    pen.fillStyle = plot.layer === "park" && lines && !on ? lines : PLOT_COLORS[plot.kind];
    pen.globalAlpha = on ? Math.max(fill, 0.42) : fill;
    pen.fill(path, "evenodd");
    pen.strokeStyle = PLOT_COLORS[plot.kind];
    pen.globalAlpha = on ? 1 : alpha;
    pen.lineWidth = on ? width + 4 : width;
    pen.stroke(path);
  }
  pen.globalAlpha = 1;
}

/** Top of a province: its tint, shaded by the elevation, crossed by the rivers, under the plots. */
export function provinceMaterial(THREE: typeof Three, relief: Relief): Three.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.82, normalMap: relief.normal, normalScale: new THREE.Vector2(0.95, 0.95) });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.reliefData = { value: relief.data };
    shader.uniforms.reliefPlots = { value: relief.plots };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D reliefData;\nuniform sampler2D reliefPlots;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec4 land = texture2D(reliefData, vNormalMapUv);
        float level = clamp(land.r * 2.0 - 1.0, 0.0, 1.0);
        diffuseColor.rgb *= 0.7 + 0.62 * level;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.56, 0.55), smoothstep(0.15, 0.7, land.g) * 0.85);
        vec4 plot = texture2D(reliefPlots, (vNormalMapUv - 0.5) * ${(RELIEF_SPAN / PLOT_SPAN).toFixed(5)} + 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, plot.rgb, plot.a);`,
      );
  };
  return material;
}

/** Around the country: neighbouring relief in the dark, and the Atlantic with its depth lines. */
export function groundMaterial(THREE: typeof Three, relief: Relief): Three.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, normalMap: relief.normal, normalScale: new THREE.Vector2(0.8, 0.8) });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.reliefData = { value: relief.data };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D reliefData;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec4 land = texture2D(reliefData, vNormalMapUv);
        float shore = smoothstep(0.35, 0.65, land.b);
        float level = clamp(land.r * 2.0 - 1.0, 0.0, 1.0);
        float depth = clamp(1.0 - land.r * 2.0, 0.0, 1.0);
        vec3 sea = mix(vec3(0.022, 0.115, 0.098), vec3(0.006, 0.034, 0.038), smoothstep(0.1, 0.9, depth));
        sea += vec3(0.035, 0.1, 0.085) * land.g * (1.0 - 0.6 * depth);
        vec3 ground = vec3(0.02, 0.062, 0.03) * (0.7 + 1.1 * level);
        ground = mix(ground, vec3(0.04, 0.12, 0.11), smoothstep(0.2, 0.8, land.g) * 0.7);
        diffuseColor.rgb = mix(sea, ground, shore);
        float edge = length((vNormalMapUv - 0.5) * vec2(2.0, 2.0));
        diffuseColor.a = 1.0 - smoothstep(0.66, 1.0, edge);`,
      );
  };
  return material;
}

/** A thin light rising from a management unit. */
export function beamMaterial(THREE: typeof Three): Three.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { glow: { value: 0.9 }, tint: { value: new THREE.Color(PLOT_COLORS.units) } },
    vertexShader: "varying float vUp; void main() { vUp = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "varying float vUp; uniform float glow; uniform vec3 tint; void main() { gl_FragColor = vec4(tint, glow * (0.95 - 0.55 * vUp)); }",
  });
}

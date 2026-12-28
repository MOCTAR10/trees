/**
 * Faint contour lines behind the pages of the desktop frame (WebGL, no
 * library). They settle on opening, then follow the scroll of the page and the
 * mouse; no frame is drawn while nothing moves. Without WebGL the page stays plain.
 */
import React from "react";

import { useTheme } from "../design/ThemeProvider";

const SETTLE_MS = 5000;

const VERTEX = "attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }";
const FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 size;
uniform float ratio;
uniform float grain;
uniform vec2 shift;
uniform float drift;
uniform vec3 line;
uniform vec3 gold;
uniform float strength;
float slope(vec2 cell, vec2 off) {
  vec3 q = fract(vec3(cell.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  float turn = fract((q.x + q.y) * q.z) * 6.2831853;
  return dot(vec2(cos(turn), sin(turn)), off);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float low = mix(slope(i, f), slope(i + vec2(1.0, 0.0), f - vec2(1.0, 0.0)), u.x);
  float high = mix(slope(i + vec2(0.0, 1.0), f - vec2(0.0, 1.0)), slope(i + vec2(1.0, 1.0), f - vec2(1.0, 1.0)), u.x);
  return mix(low, high, u.y) + 0.5;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / ratio;
  vec2 p = (px + shift) / grain;
  vec2 bend = vec2(noise(p * 0.8 + drift), noise(p * 0.8 + 19.0 - drift));
  float height = noise(p + bend * 1.1) * 0.75 + noise(p * 2.1 + bend + 7.0) * 0.25;
  float level = height * 17.0;
  float rank = floor(level + 0.5);
  float away = abs(level - rank) / max(fwidth(level), 0.0001);
  float main = 1.0 - step(0.5, mod(rank, 5.0));
  float ink = 1.0 - smoothstep(0.25 * ratio, (0.9 + 0.2 * main) * ratio, away);
  gl_FragColor = vec4(mix(line, gold, main), 1.0) * ink * mix(0.06, 0.13, main) * strength;
}`;

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Lines at the edges only: the middle stays plain for what is read there. */
const EDGES = "radial-gradient(ellipse 62% 58% at 50% 48%, transparent 42%, black 92%)";

/** `fine`: smaller and clearer contours (sign-in page). `edges`: none behind the middle. */
export default function ContourBackdrop({ fine = false, edges = false }: { fine?: boolean; edges?: boolean }) {
  const theme = useTheme();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const line = theme.c.olive;
  const gold = theme.c.gold;

  React.useEffect(() => {
    const surface = canvas.current;
    const gl = surface?.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
    if (!surface || !gl || !gl.getExtension("OES_standard_derivatives")) return;
    const program = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(kind);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, "at");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const places = { size: at("size"), ratio: at("ratio"), shift: at("shift"), drift: at("drift"), strength: at("strength") };
    gl.uniform3f(at("line"), ...channels(line));
    gl.uniform3f(at("gold"), ...channels(gold));

    gl.uniform1f(at("grain"), fine ? 250 : 520);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const mouse = { x: 0, y: 0 };
    const view = { x: 0, y: 0 };
    let frame = 0;
    let opened = 0;
    let scrolled = 0;
    const seen = new WeakMap<HTMLElement, number>();

    const draw = (now: number) => {
      frame = 0;
      if (gl.isContextLost()) return;
      opened = opened || now;
      const age = still ? 1 : Math.min(1, (now - opened) / SETTLE_MS);
      const eased = 1 - (1 - age) ** 3;
      view.x += (mouse.x - view.x) * 0.06;
      view.y += (mouse.y - view.y) * 0.06;
      gl.viewport(0, 0, surface.width, surface.height);
      gl.uniform2f(places.size, surface.width, surface.height);
      gl.uniform1f(places.ratio, ratio);
      gl.uniform2f(places.shift, view.x * 26, scrolled * 0.55 + view.y * 18);
      gl.uniform1f(places.drift, eased * 0.55);
      gl.uniform1f(places.strength, Math.min(1, eased * 1.6) * (fine ? 2.1 : 1));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (age < 1 || Math.abs(mouse.x - view.x) + Math.abs(mouse.y - view.y) > 0.004) wake();
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    /** Only the scroll of the page counts, not the one inside a card; changing page never makes the lines jump. */
    const scroll = (e: Event) => {
      const box = e.target;
      if (!(box instanceof HTMLElement) || box.clientHeight < surface.clientHeight * 0.6 || box.clientWidth < surface.clientWidth * 0.6) return;
      scrolled += box.scrollTop - (seen.get(box) ?? 0);
      seen.set(box, box.scrollTop);
      wake();
    };
    const resize = () => {
      surface.width = Math.round(surface.clientWidth * ratio);
      surface.height = Math.round(surface.clientHeight * ratio);
      wake();
    };
    const follow = (e: PointerEvent) => {
      if (still) return;
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
      wake();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    window.addEventListener("pointermove", follow, { passive: true });
    document.addEventListener("scroll", scroll, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", follow);
      document.removeEventListener("scroll", scroll, { capture: true });
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [line, gold, fine]);

  return (
    <div
      aria-hidden
      style={{ position: "absolute", inset: 0, pointerEvents: "none", ...(edges ? { maskImage: EDGES, WebkitMaskImage: EDGES } : null) }}
      data-testid="contour-backdrop">
      <canvas ref={canvas} style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  );
}

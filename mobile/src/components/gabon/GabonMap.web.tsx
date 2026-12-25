/**
 * Relief map of Gabon for the desktop web dashboard (WebGL). The height and
 * the tint of a province both show the chosen figure. Three.js is loaded on
 * demand; frames are drawn only while something moves.
 */
import React from "react";
import type { Color, LineBasicMaterial, LineLoop, Mesh, MeshStandardMaterial } from "three";

import { useTheme } from "../../design/ThemeProvider";
import { fr } from "../../i18n/fr";
import GabonFlatMap from "./GabonFlatMap";
import { GabonMapProps, project, PROVINCE_SHAPES, provinceColor, sharesOf } from "./geometry";

const BASE_HEIGHT = 0.1;
const RELIEF = 0.2;
const LABELS = 4;
const GOLD = "#D9B44A";
const EDGE_FADE =
  "linear-gradient(to right, transparent, #000 7%, #000 95%, transparent), linear-gradient(to bottom, transparent, #000 6%, #000 96%, transparent)";

interface Block {
  code: string;
  mesh: Mesh;
  edge: LineLoop;
  top: MeshStandardMaterial;
  side: MeshStandardMaterial;
  line: LineBasicMaterial;
  center: [number, number];
  height: number;
  target: number;
  color: Color;
  lift: number;
}

export default function GabonMap(props: GabonMapProps) {
  const { provinces, values, detail, onOpen, focus = null, onFocus, height } = props;
  const theme = useTheme();
  const host = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const tags = React.useRef<Record<string, HTMLDivElement | null>>({});
  const equator = React.useRef<HTMLDivElement>(null);
  const live = React.useRef({ focus, onOpen, onFocus, shares: {} as Record<string, number>, wake: () => {}, apply: () => {} });
  const [failed, setFailed] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  live.current.onOpen = onOpen;
  live.current.onFocus = onFocus;

  React.useEffect(() => {
    live.current.focus = focus;
    live.current.wake();
  }, [focus]);

  const signature = Object.entries(values)
    .map(([code, v]) => `${code}:${v}`)
    .join("|");
  live.current.shares = sharesOf(values);
  const hasData = signature.length > 0;

  React.useEffect(() => {
    live.current.apply();
  }, [signature]);

  React.useEffect(() => {
    const box = host.current;
    const surface = canvas.current;
    if (!box || !surface || !hasData) return;
    let disposed = false;
    let cleanup = () => {};

    void import("three")
      .then((THREE) => {
        if (disposed) return;
        const renderer = new THREE.WebGLRenderer({ canvas: surface, antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = true;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
        camera.up.set(0, 0, 1);

        scene.add(new THREE.HemisphereLight("#F3F6E4", "#16301D", 1.7));
        const sun = new THREE.DirectionalLight("#FFF3D2", 2.6);
        sun.position.set(-5, -3.5, 7.5);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.bias = -0.0006;
        sun.shadow.normalBias = 0.02;
        sun.shadow.radius = 5;
        Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 20 });
        scene.add(sun);

        const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.38 }));
        ground.receiveShadow = true;
        scene.add(ground);

        const parallel = (lat: number, opacity: number, color: string) => {
          const points = [project(4, lat), project(19, lat)].map(([x, y]) => new THREE.Vector3(x, y, 0.002));
          const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
          scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
        };
        const meridian = (lon: number) => {
          const points = [project(lon, -7), project(lon, 6)].map(([x, y]) => new THREE.Vector3(x, y, 0.002));
          const material = new THREE.LineBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.07 });
          scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
        };
        for (let lat = -6; lat <= 5; lat += 1) parallel(lat, lat === 0 ? 0.6 : 0.07, lat === 0 ? GOLD : "#FFFFFF");
        for (let lon = 5; lon <= 18; lon += 1) meridian(lon);

        const blocks: Block[] = PROVINCE_SHAPES.map(({ code, points, center }) => {
          const outline = points.map(([x, y]) => new THREE.Vector2(x, y));
          const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 1, bevelEnabled: false });
          const color = new THREE.Color(provinceColor(0));
          const top = new THREE.MeshStandardMaterial({ color: color.clone(), roughness: 0.78 });
          const side = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.7), roughness: 0.9 });
          const mesh = new THREE.Mesh(geometry, [top, side]);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.code = code;
          const line = new THREE.LineBasicMaterial({ color: "#E6EDCF", transparent: true, opacity: 0.45 });
          const edge = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(points.map(([x, y]) => new THREE.Vector3(x, y, 0))),
            line,
          );
          scene.add(mesh, edge);
          return { code, mesh, edge, top, side, line, center, height: BASE_HEIGHT, target: BASE_HEIGHT, color, lift: 0 };
        });

        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const pointer = { x: 0, y: 0 };
        const view = { x: 0, y: 0 };
        let width = 0;
        let tall = 0;
        let frame = 0;
        let shownOnce = false;

        const place = (el: HTMLElement | null, x: number, y: number, z: number) => {
          if (!el) return;
          const v = new THREE.Vector3(x, y, z).project(camera);
          el.style.transform = `translate(${((v.x + 1) / 2) * width}px, ${((1 - v.y) / 2) * tall}px)`;
          el.style.visibility = "visible";
        };

        const draw = () => {
          frame = 0;
          if (disposed || !width) return;
          let moving = false;
          const follow = (from: number, to: number, speed: number) => {
            if (still || Math.abs(to - from) < 0.001) return to;
            moving = true;
            return from + (to - from) * speed;
          };
          view.x = follow(view.x, pointer.x, 0.08);
          view.y = follow(view.y, pointer.y, 0.08);
          const azimuth = -0.16 + view.x * 0.16;
          const tilt = 0.78 + view.y * 0.06;
          const distance = Math.max(12.6, 16.2 / Math.max(0.6, camera.aspect));
          camera.position.set(
            Math.sin(azimuth) * Math.sin(tilt) * distance,
            -Math.cos(azimuth) * Math.sin(tilt) * distance,
            Math.cos(tilt) * distance,
          );
          camera.lookAt(0, -0.22, 0);
          camera.updateMatrixWorld();
          for (const b of blocks) {
            const on = live.current.focus === b.code;
            b.lift = follow(b.lift, on ? 0.08 : 0, 0.2);
            b.height = follow(b.height, b.target, 0.09);
            const top = b.height + b.lift;
            if (still || !moving) b.top.color.copy(b.color);
            else b.top.color.lerp(b.color, 0.1);
            b.side.color.copy(b.top.color).multiplyScalar(0.7);
            b.mesh.scale.z = top;
            b.edge.position.z = top + 0.006;
            b.edge.renderOrder = on ? 2 : 1;
            b.line.color.set(on ? GOLD : "#E6EDCF");
            b.line.opacity = on ? 1 : 0.45;
            b.top.emissive.set(on ? "#4A4218" : "#000000");
            place(tags.current[b.code] ?? null, b.center[0], b.center[1], top);
          }
          const [ex, ey] = project(8.35, 0);
          place(equator.current, ex, ey, 0);
          renderer.render(scene, camera);
          if (!shownOnce) {
            shownOnce = true;
            setReady(true);
          }
          if (moving) wake();
        };
        const wake = () => {
          if (!frame && !disposed) frame = requestAnimationFrame(draw);
        };
        live.current.wake = wake;
        live.current.apply = () => {
          for (const b of blocks) {
            const share = live.current.shares[b.code] ?? 0;
            b.target = BASE_HEIGHT + share * RELIEF;
            b.color.set(provinceColor(share));
          }
          wake();
        };
        live.current.apply();

        const resize = () => {
          width = box.clientWidth;
          tall = box.clientHeight;
          if (!width || !tall) return;
          renderer.setSize(width, tall, false);
          camera.aspect = width / tall;
          camera.updateProjectionMatrix();
          wake();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(box);

        const ray = new THREE.Raycaster();
        const pick = (e: PointerEvent | MouseEvent): string | null => {
          const r = surface.getBoundingClientRect();
          const at = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
          ray.setFromCamera(at, camera);
          return (ray.intersectObjects(blocks.map((b) => b.mesh))[0]?.object.userData.code as string | undefined) ?? null;
        };
        const move = (e: PointerEvent) => {
          const r = surface.getBoundingClientRect();
          pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
          pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
          const code = pick(e);
          surface.style.cursor = code ? "pointer" : "default";
          if (code !== live.current.focus) live.current.onFocus?.(code);
          wake();
        };
        const leave = () => {
          pointer.x = 0;
          pointer.y = 0;
          live.current.onFocus?.(null);
          wake();
        };
        const click = (e: MouseEvent) => {
          const code = pick(e);
          if (code) live.current.onOpen?.(code);
        };
        const lost = (e: Event) => {
          e.preventDefault();
          setFailed(true);
        };
        surface.addEventListener("pointermove", move);
        surface.addEventListener("pointerleave", leave);
        surface.addEventListener("click", click);
        surface.addEventListener("webglcontextlost", lost);

        cleanup = () => {
          cancelAnimationFrame(frame);
          observer.disconnect();
          live.current.wake = () => {};
          live.current.apply = () => {};
          surface.removeEventListener("pointermove", move);
          surface.removeEventListener("pointerleave", leave);
          surface.removeEventListener("click", click);
          surface.removeEventListener("webglcontextlost", lost);
          scene.traverse((node) => {
            const item = node as Mesh;
            item.geometry?.dispose();
            const materials = Array.isArray(item.material) ? item.material : item.material ? [item.material] : [];
            materials.forEach((m) => m.dispose());
          });
          sun.dispose();
          renderer.dispose();
        };
        resize();
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [hasData]);

  if (failed) return <GabonFlatMap {...props} />;

  const compact = height < 320;
  const labelled = provinces.filter((p) => values[p.code] > 0).sort((a, b) => values[b.code] - values[a.code]).slice(0, LABELS);
  const shown = provinces.filter((p) => p.code === focus || (!focus && labelled.includes(p)));
  const tag: React.CSSProperties = { position: "absolute", left: 0, top: 0, visibility: "hidden", pointerEvents: "none" };

  return (
    <div
      ref={host}
      role="img"
      aria-label={fr.ministry.map.aria}
      data-testid="gabon-relief"
      style={{ position: "relative", width: "100%", height, overflow: "hidden" }}
    >
      <canvas
        ref={canvas}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          opacity: ready ? 1 : 0,
          transition: "opacity 500ms",
          maskImage: EDGE_FADE,
          maskComposite: "intersect",
        }}
      />
      <div style={{ position: "absolute", inset: 0, opacity: ready ? 0 : 1, transition: "opacity 500ms", pointerEvents: "none" }}>
        <GabonFlatMap {...props} />
      </div>
      <div ref={equator} style={tag}>
        <span style={{ position: "absolute", bottom: 3, whiteSpace: "nowrap", color: GOLD, fontFamily: theme.fonts.displaySemi, fontSize: 12 }}>
          {fr.ministry.map.equator}
        </span>
      </div>
      {provinces.map((p) => (
        <div
          key={p.code}
          ref={(el) => {
            tags.current[p.code] = el;
          }}
          style={tag}
        >
          <div
            style={{
              position: "absolute",
              transform: "translate(-50%, -100%)",
              opacity: shown.includes(p) ? 1 : 0,
              transition: "opacity 160ms",
              whiteSpace: "nowrap",
              textAlign: "center",
              padding: "5px 10px",
              borderRadius: theme.radius.sm,
              background: "rgba(13,33,20,0.86)",
              border: `1px solid ${p.code === focus ? GOLD : "rgba(255,255,255,0.18)"}`,
              color: "#FFFFFF",
            }}
          >
            <div style={{ fontFamily: theme.fonts.bodyBold, fontSize: 13, lineHeight: "17px" }}>{p.name}</div>
            {compact && p.code !== focus ? null : (
              <div style={{ fontFamily: theme.fonts.body, fontSize: 12, lineHeight: "16px", color: theme.c.onForestMuted }}>
                {detail(p)}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

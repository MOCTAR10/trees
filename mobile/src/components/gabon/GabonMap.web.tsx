/**
 * Relief map of Gabon for the desktop web dashboard (WebGL). The height and
 * the tint of a province both show the chosen figure; its surface carries the
 * real elevation, the rivers and the plots (management units, concessions,
 * parks). Three.js is loaded on demand; frames are drawn only while something
 * moves.
 */
import React from "react";
import type { Color, Group, LineBasicMaterial, LineLoop, Mesh, MeshStandardMaterial, ShaderMaterial } from "three";

import { useTheme } from "../../design/ThemeProvider";
import { fr } from "../../i18n/fr";
import GabonFlatMap from "./GabonFlatMap";
import { GabonMapProps, project, PROVINCE_SHAPES, provinceColor, sharesOf } from "./geometry";
import { inside, NO_PLOTS, Plot, PLOT_COLORS, plotAt, PlotKind, Site } from "./plots";
import { beamMaterial, groundMaterial, loadRelief, provinceMaterial, RELIEF_SPAN } from "./relief.web";

const BASE_HEIGHT = 0.1;
const RELIEF = 0.2;
const LABELS = 4;
const BEAM = 0.34;
const NONE: Record<PlotKind, boolean> = { units: false, concessions: false, parks: false };
const GOLD = "#D9B44A";
const EDGE = "#EEF3DA";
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

interface Beacon {
  site: Site;
  province: string;
  group: Group;
  beam: Mesh;
  gem: Mesh;
  light: ShaderMaterial;
  rise: number;
}

type Pointed = { plot: Plot | null; site: Site | null };
const NOTHING: Pointed = { plot: null, site: null };

export default function GabonMap(props: GabonMapProps) {
  const { provinces, values, detail, onOpen, focus = null, onFocus, height, plots = NO_PLOTS, shown: layers = NONE } = props;
  const theme = useTheme();
  const host = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const tags = React.useRef<Record<string, HTMLDivElement | null>>({});
  const equator = React.useRef<HTMLDivElement>(null);
  const card = React.useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = React.useState<Pointed>(NOTHING);
  const live = React.useRef({ focus, onOpen, onFocus, plots, layers, shares: {} as Record<string, number>, wake: () => {}, apply: () => {}, lay: () => {} });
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
  live.current.plots = plots;
  live.current.layers = layers;
  const hasData = signature.length > 0;

  React.useEffect(() => {
    live.current.apply();
  }, [signature]);

  React.useEffect(() => {
    live.current.lay();
  }, [plots, layers.units, layers.concessions, layers.parks]);

  React.useEffect(() => {
    const box = host.current;
    const surface = canvas.current;
    if (!box || !surface || !hasData) return;
    let disposed = false;
    let cleanup = () => {};

    void import("three")
      .then(async (THREE) => {
        if (disposed) return;
        const renderer = new THREE.WebGLRenderer({ canvas: surface, antialias: true, alpha: true });
        const relief = await loadRelief(THREE, Math.min(8, renderer.capabilities.getMaxAnisotropy())).catch((err) => {
          renderer.dispose();
          throw err;
        });
        if (disposed) {
          relief.dispose();
          renderer.dispose();
          return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = true;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
        camera.up.set(0, 0, 1);

        scene.add(new THREE.HemisphereLight("#EAF2E0", "#1B3A24", 1.35));
        const sun = new THREE.DirectionalLight("#FFF0CC", 3.1);
        sun.position.set(-6.5, 1.6, 6.2);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.bias = -0.0006;
        sun.shadow.normalBias = 0.02;
        sun.shadow.radius = 5;
        Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 20 });
        scene.add(sun);

        const flatSquare = () => {
          const plane = new THREE.PlaneGeometry(RELIEF_SPAN, RELIEF_SPAN);
          const at = plane.attributes.position;
          for (let i = 0; i < at.count; i += 1) plane.attributes.uv.setXY(i, at.getX(i), at.getY(i));
          return plane;
        };
        const ground = new THREE.Mesh(flatSquare(), groundMaterial(THREE, relief));
        ground.receiveShadow = true;
        scene.add(ground);

        const equatorLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([project(6.9, 0), project(16.3, 0)].map(([x, y]) => new THREE.Vector3(x, y, 0.004))),
          new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.55 }),
        );
        scene.add(equatorLine);

        const blocks: Block[] = PROVINCE_SHAPES.map(({ code, points, center }) => {
          const outline = points.map(([x, y]) => new THREE.Vector2(x, y));
          const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 1, bevelEnabled: false });
          const color = new THREE.Color(provinceColor(0));
          const top = provinceMaterial(THREE, relief);
          top.color.copy(color);
          const side = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.55), roughness: 0.9 });
          const mesh = new THREE.Mesh(geometry, [top, side]);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.code = code;
          const line = new THREE.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.6 });
          const edge = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(points.map(([x, y]) => new THREE.Vector3(x, y, 0))),
            line,
          );
          scene.add(mesh, edge);
          return { code, mesh, edge, top, side, line, center, height: 0.01, target: BASE_HEIGHT, color, lift: 0 };
        });

        const beacons: Beacon[] = [];
        const gemShape = new THREE.OctahedronGeometry(0.05);
        const beamShape = new THREE.CylinderGeometry(0.009, 0.016, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
        const ringShape = new THREE.RingGeometry(0.055, 0.075, 40);
        const dropBeacons = () => {
          for (const { group, beam, gem } of beacons.splice(0)) {
            scene.remove(group);
            for (const mesh of [beam, gem]) (mesh.material as MeshStandardMaterial).dispose();
          }
        };
        const ringPaint = new THREE.MeshBasicMaterial({ color: PLOT_COLORS.units, transparent: true, opacity: 0.95, depthWrite: false });
        live.current.lay = () => {
          dropBeacons();
          for (const site of live.current.layers.units ? live.current.plots.sites : []) {
            const province = PROVINCE_SHAPES.find((p) => inside([p.points], site.at))?.code;
            if (!province) continue;
            const light = beamMaterial(THREE);
            const beam = new THREE.Mesh(beamShape, light);
            const gem = new THREE.Mesh(gemShape, new THREE.MeshStandardMaterial({ color: "#FFE08A", emissive: "#B98A1C", roughness: 0.3 }));
            const ring = new THREE.Mesh(ringShape, ringPaint);
            ring.position.z = 0.012;
            for (const mesh of [beam, gem]) mesh.userData.site = site;
            const group = new THREE.Group();
            group.add(beam, gem, ring);
            group.position.set(site.at[0], site.at[1], 0);
            scene.add(group);
            beacons.push({ site, province, group, beam, gem, light, rise: 0 });
          }
          relief.paint(live.current.plots.plots, live.current.layers, hover.plot);
          live.current.wake();
        };
        let hover: Pointed = NOTHING;

        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const pointer = { x: 0, y: 0 };
        const view = { x: 0, y: 0 };
        let intro = 0;
        let width = 0;
        let tall = 0;
        let frame = 0;
        let last = 0;
        let shownOnce = false;

        const place = (el: HTMLElement | null, x: number, y: number, z: number) => {
          if (!el) return;
          const v = new THREE.Vector3(x, y, z).project(camera);
          el.style.transform = `translate(${((v.x + 1) / 2) * width}px, ${((1 - v.y) / 2) * tall}px)`;
          el.style.visibility = "visible";
        };

        const draw = (now: number) => {
          frame = 0;
          if (disposed || !width) return;
          /** Frames of 1/60 s since the last drawing: the same pace on every screen. */
          const beat = last ? Math.min(8, Math.max(0.25, (now - last) / 16.7)) : 1;
          let moving = false;
          const follow = (from: number, to: number, speed: number) => {
            if (still || Math.abs(to - from) < 0.001) return to;
            moving = true;
            return from + (to - from) * (1 - (1 - speed) ** beat);
          };
          intro = follow(intro, 1, 0.045);
          view.x = follow(view.x, pointer.x, 0.08);
          view.y = follow(view.y, pointer.y, 0.08);
          const azimuth = -0.13 + view.x * 0.16 - (1 - intro) * 0.45;
          const tilt = 0.72 + view.y * 0.06 + (1 - intro) * 0.22;
          const distance = Math.max(13.4, 16.2 / Math.max(0.6, camera.aspect)) + (1 - intro) * 2.5;
          camera.position.set(
            Math.sin(azimuth) * Math.sin(tilt) * distance,
            -Math.cos(azimuth) * Math.sin(tilt) * distance,
            Math.cos(tilt) * distance,
          );
          camera.lookAt(0.1, -0.2, 0);
          camera.updateMatrixWorld();
          for (const b of blocks) {
            const on = live.current.focus === b.code;
            b.lift = follow(b.lift, on ? 0.08 : 0, 0.2);
            b.height = follow(b.height, b.target, 0.09);
            const top = b.height + b.lift;
            if (still || !moving) b.top.color.copy(b.color);
            else b.top.color.lerp(b.color, 1 - 0.9 ** beat);
            b.side.color.copy(b.top.color).multiplyScalar(0.55);
            b.mesh.scale.z = top;
            b.edge.position.z = top + 0.006;
            b.edge.renderOrder = on ? 2 : 1;
            b.line.color.set(on ? GOLD : EDGE);
            b.line.opacity = on ? 1 : 0.6;
            b.top.emissive.set(on ? "#4A4218" : "#000000");
            place(tags.current[b.code] ?? null, b.center[0], b.center[1], top);
          }
          for (const b of beacons) {
            const on = hover.site === b.site;
            b.rise = follow(b.rise, on ? 1.3 : 1, 0.1);
            const base = blocks.find((p) => p.code === b.province);
            b.group.position.z = (base ? base.height + base.lift : BASE_HEIGHT) + 0.004;
            b.beam.scale.set(on ? 1.7 : 1, on ? 1.7 : 1, BEAM * b.rise + 0.001);
            b.gem.position.z = BEAM * b.rise + 0.04;
            b.gem.scale.setScalar(on ? 1.35 : 1);
            b.light.uniforms.glow.value = on ? 1.3 : 0.9;
          }
          let lon = 7.35;
          const left = (at: number) => ((new THREE.Vector3(...project(at, 0), 0).project(camera).x + 1) / 2) * width;
          while (lon < 8.7 && left(lon) < 14) lon += 0.05;
          const [ex, ey] = project(lon, 0);
          place(equator.current, ex, ey, 0);
          renderer.render(scene, camera);
          if (!shownOnce) {
            shownOnce = true;
            setReady(true);
          }
          last = moving ? now : 0;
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
        const pick = (e: PointerEvent | MouseEvent): { code: string | null } & Pointed => {
          const r = surface.getBoundingClientRect();
          const at = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
          ray.setFromCamera(at, camera);
          const land = ray.intersectObjects(blocks.map((b) => b.mesh))[0];
          const beacon = beacons
            .map((b) => {
              const v = new THREE.Vector3(b.site.at[0], b.site.at[1], b.group.position.z + BEAM).project(camera);
              const foot = new THREE.Vector3(b.site.at[0], b.site.at[1], b.group.position.z).project(camera);
              const px = (((v.x + foot.x) / 2 + 1) / 2) * width - (e.clientX - r.left);
              const top = ((1 - v.y) / 2) * tall - 10;
              const bottom = ((1 - foot.y) / 2) * tall + 8;
              const y = e.clientY - r.top;
              return { b, gap: y >= top && y <= bottom ? Math.abs(px) : Infinity };
            })
            .sort((p, q) => p.gap - q.gap)[0];
          const site = beacon && beacon.gap < 12 ? beacon.b : null;
          const code = site?.province ?? (land?.object.userData.code as string | undefined) ?? null;
          const plot = site || !land ? null : plotAt(live.current.plots.plots, live.current.layers, [land.point.x, land.point.y]);
          const unit = plot?.layer === "ufa" ? (live.current.plots.sites.find((x) => x.id === plot.id) ?? null) : null;
          return { code, plot, site: site?.site ?? unit };
        };
        const point = (next: Pointed) => {
          if (next.plot === hover.plot && next.site === hover.site) return;
          const repaint = next.plot !== hover.plot;
          hover = next;
          if (repaint) relief.paint(live.current.plots.plots, live.current.layers, hover.plot);
          setPointed(next);
        };
        const move = (e: PointerEvent) => {
          const r = surface.getBoundingClientRect();
          pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
          pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
          const { code, plot, site } = pick(e);
          point({ plot, site });
          if (card.current) {
            const left = e.clientX - r.left;
            const below = e.clientY - r.top;
            const flip = left > width * 0.62;
            const up = below > tall * 0.55;
            card.current.style.transform = `translate(${left + (flip ? -16 : 16)}px, ${below + (up ? -12 : 16)}px) translate(${flip ? "-100%" : "0"}, ${up ? "-100%" : "0"})`;
          }
          surface.style.cursor = code ? "pointer" : "default";
          if (code !== live.current.focus) live.current.onFocus?.(code);
          wake();
        };
        const leave = () => {
          pointer.x = 0;
          pointer.y = 0;
          point(NOTHING);
          live.current.onFocus?.(null);
          wake();
        };
        const click = (e: MouseEvent) => {
          const { code } = pick(e);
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
          live.current.lay = () => {};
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
          dropBeacons();
          [gemShape, beamShape, ringShape, ringPaint, relief, sun].forEach((item) => item.dispose());
          renderer.dispose();
        };
        live.current.lay();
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

  const compact = height < 320;
  /** Kept clear of the controls laid over the map on the desktop. */
  const margin = height > 400 ? 52 : 0;
  if (failed) {
    return (
      <div style={{ padding: `${margin}px 0`, height: height - 2 * margin }}>
        <GabonFlatMap {...props} height={height - 2 * margin} />
      </div>
    );
  }

  const labelled = provinces.filter((p) => values[p.code] > 0).sort((a, b) => values[b.code] - values[a.code]).slice(0, LABELS);
  const shown = provinces.filter((p) => p.code === focus || (!focus && labelled.includes(p)));
  const about = describe(pointed);
  const tag: React.CSSProperties = { position: "absolute", left: 0, top: 0, visibility: "hidden", pointerEvents: "none" };

  return (
    <div
      ref={host}
      role="img"
      aria-label={fr.ministry.map.aria}
      data-testid="gabon-relief"
      data-ready={ready}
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
        <div style={{ paddingTop: margin }}>
          <GabonFlatMap {...props} plots={NO_PLOTS} height={height - 2 * margin} />
        </div>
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
              transform: "translate(-50%, 6px)",
              opacity: shown.includes(p) && !(about && p.code === focus) ? 1 : 0,
              transition: "opacity 160ms",
              whiteSpace: "nowrap",
              textAlign: "center",
              padding: "4px 10px",
              borderRadius: theme.radius.sm,
              background: p.code === focus ? "rgba(10,28,17,0.92)" : "rgba(10,28,17,0.55)",
              borderBottom: `2px solid ${p.code === focus ? GOLD : "rgba(217,180,74,0.55)"}`,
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
      <div ref={card} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", zIndex: 3 }} data-testid="map-card">
        {about ? (
          <div
            style={{
              maxWidth: 290,
              padding: "10px 14px",
              borderRadius: theme.radius.md,
              background: "rgba(10,28,17,0.95)",
              border: "1px solid rgba(255,255,255,0.16)",
              borderLeft: `3px solid ${about.color}`,
              boxShadow: "0 14px 34px rgba(0,0,0,0.42)",
              color: "#FFFFFF",
              fontFamily: theme.fonts.body,
              fontSize: 12.5,
              lineHeight: "17px",
            }}
          >
            <div style={{ color: about.color, fontFamily: theme.fonts.displaySemi, fontSize: 12.5 }}>{about.type}</div>
            <div style={{ fontFamily: theme.fonts.bodyBold, fontSize: 14, lineHeight: "19px" }}>{about.name}</div>
            {about.lines.map((line) => (
              <div key={line} style={{ color: theme.c.onForestMuted }}>
                {line}
              </div>
            ))}
            {about.blocks.length ? (
              <div style={{ marginTop: 7, paddingTop: 7, borderTop: "1px solid rgba(255,255,255,0.16)" }}>
                {about.blocks.map((b) => (
                  <div key={b.name} style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                    <span>{b.name}</span>
                    <span style={{ fontFamily: theme.fonts.bodyBold, whiteSpace: "nowrap" }}>{fr.titles.aacStatus[b.status] ?? b.status}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** What the card under the mouse says about a unit, a concession or a park. */
function describe({ plot, site }: Pointed) {
  const words = fr.ministry.map.plots;
  if (site) {
    const lines = [site.holder, site.title].filter((x): x is string => !!x);
    return { type: words.unit, color: PLOT_COLORS.units, name: site.name, lines, blocks: site.blocks };
  }
  if (!plot) return null;
  const park = plot.kind === "parks";
  return { type: park ? words.park : words.concession, color: PLOT_COLORS[plot.kind], name: plot.name, lines: park ? [] : [words.source], blocks: [] };
}

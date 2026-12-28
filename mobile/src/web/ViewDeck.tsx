/** Everything to move around the relief map: angle, bearing, height of the relief, orbit, zoom. */
import React, { useRef } from "react";

import { fr } from "../i18n/fr";

export type Angle = "sky" | "tilt" | "low";
const ANGLES: Angle[] = ["sky", "tilt", "low"];
const t = fr.map.deck;

export const DECK_STYLE = `
.fn-deck { position: absolute; right: 12px; bottom: 34px; width: 152px; box-sizing: border-box; padding: 8px; display: flex; flex-direction: column; gap: 8px; border-radius: 14px; background: rgba(12,34,21,0.94); border: 1px solid rgba(227,198,106,0.38); box-shadow: 0 10px 28px rgba(6,18,11,0.4); color: #fff; font: 12px AtkinsonHyperlegible_400Regular, sans-serif; user-select: none; }
.fn-deck button { display: flex; align-items: center; justify-content: center; border: 0; padding: 0; margin: 0; background: transparent; color: #fff; cursor: pointer; font: 700 13px BarlowSemiCondensed_700Bold, sans-serif; border-radius: 8px; min-width: 32px; height: 32px; }
.fn-deck button:hover { background: rgba(255,255,255,0.14); }
.fn-deck button:focus-visible, .fn-deck input:focus-visible { outline: 2px solid #E3C66A; outline-offset: 1px; }
.fn-deck button[aria-pressed="true"] { background: #C99A1E; color: #12301C; }
.fn-row { display: flex; gap: 2px; }
.fn-row button { flex: 1; }
.fn-dial { position: relative; width: 116px; height: 116px; margin: 0 auto; }
.fn-ring { position: absolute; inset: 0; cursor: grab; touch-action: none; }
.fn-ring:active { cursor: grabbing; }
.fn-dial button { position: absolute; width: 32px; }
.fn-north { left: 42px; top: 42px; background: rgba(255,255,255,0.1) !important; border-radius: 50% !important; }
.fn-relief { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.fn-relief input { flex: 1; min-width: 0; accent-color: #D9B44A; height: 20px; cursor: pointer; }
.fn-small .fn-deck { bottom: 84px; right: 16px; width: auto; padding: 4px; }
.fn-small .fn-dial, .fn-small .fn-relief, .fn-small .fn-extra { display: none; }
`;

const Arrow = ({ turn }: { turn: number }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${turn}deg)` }} aria-hidden>
    <path d="M3 10.5 8 5.5l5 5" />
  </svg>
);

export default function ViewDeck(props: {
  angle: Angle;
  onAngle: (a: Angle) => void;
  bearing: number;
  onBearing: (b: number, live?: boolean) => void;
  onTilt: (by: number) => void;
  relief: number;
  onRelief: (v: number) => void;
  orbiting: boolean;
  onOrbit: () => void;
  onZoom: (by: 1 | -1) => void;
}) {
  const { angle, bearing } = props;
  const grip = useRef<{ from: number; bearing: number } | null>(null);
  const pointed = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI;
  };
  return (
    <div className="fn-deck" role="group" aria-label={t.title}>
      <div className="fn-row">
        {ANGLES.map((a) => (
          <button key={a} type="button" aria-pressed={angle === a} title={t.angleHints[a]} onClick={() => props.onAngle(a)}>
            {t.angles[a]}
          </button>
        ))}
      </div>
      <div className="fn-dial">
        <div
          className="fn-ring"
          title={t.drag}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            grip.current = { from: pointed(e), bearing };
          }}
          onPointerMove={(e) => {
            if (grip.current) props.onBearing(grip.current.bearing - (pointed(e) - grip.current.from), true);
          }}
          onPointerUp={() => {
            grip.current = null;
          }}
          onPointerCancel={() => {
            grip.current = null;
          }}
        >
          <svg width="116" height="116" viewBox="-58 -58 116 116" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden>
            <circle r="55" fill="rgba(255,255,255,0.05)" stroke="rgba(227,198,106,0.55)" />
            {Array.from({ length: 24 }, (_, i) => (
              <line key={i} x1="0" x2="0" y1="-54" y2={i % 6 ? -50 : -46} stroke={i % 6 ? "rgba(255,255,255,0.4)" : "#E3C66A"} strokeWidth={i % 6 ? 1 : 1.6} transform={`rotate(${i * 15})`} />
            ))}
            <path d="M0-57 5-47H-5Z" fill="#E3C66A" />
          </svg>
        </div>
        <button type="button" style={{ left: 42, top: 10 }} title={t.lower} aria-label={t.lower} onClick={() => props.onTilt(12)}>
          <Arrow turn={0} />
        </button>
        <button type="button" style={{ left: 74, top: 42 }} title={t.right} aria-label={t.right} onClick={() => props.onBearing(bearing + 30)}>
          <Arrow turn={90} />
        </button>
        <button type="button" style={{ left: 42, top: 74 }} title={t.higher} aria-label={t.higher} onClick={() => props.onTilt(-12)}>
          <Arrow turn={180} />
        </button>
        <button type="button" style={{ left: 10, top: 42 }} title={t.left} aria-label={t.left} onClick={() => props.onBearing(bearing - 30)}>
          <Arrow turn={270} />
        </button>
        <button type="button" className="fn-north" title={t.north} aria-label={t.north} onClick={() => props.onBearing(0)}>
          N
        </button>
      </div>
      <label className="fn-relief" title={t.reliefHint}>
        {t.relief}
        <input type="range" min={0.25} max={2.5} step={0.25} value={props.relief} disabled={angle === "sky"} onChange={(e) => props.onRelief(Number(e.target.value))} />
      </label>
      <div className="fn-row fn-extra">
        <button type="button" aria-pressed={props.orbiting} title={t.orbit} aria-label={t.orbit} onClick={props.onOrbit}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15.5 9a6.5 6.5 0 1 1-2.2-4.9M13.6 1.2v3.2h-3.2" />
          </svg>
        </button>
        <button type="button" title={t.zoomOut} aria-label={t.zoomOut} onClick={() => props.onZoom(-1)}>
          <Sign />
        </button>
        <button type="button" title={t.zoomIn} aria-label={t.zoomIn} onClick={() => props.onZoom(1)}>
          <Sign plus />
        </button>
      </div>
    </div>
  );
}

function Sign({ plus = false }: { plus?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d={plus ? "M2 8h12M8 2v12" : "M2 8h12"} />
    </svg>
  );
}

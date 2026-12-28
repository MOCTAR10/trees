/** The few controls of the relief map: volume, bearing, zoom. */
import React, { useRef } from "react";

import { fr } from "../i18n/fr";

const t = fr.map.deck;

export const DECK_STYLE = `
.fn-deck { position: absolute; right: 12px; bottom: 34px; width: 48px; box-sizing: border-box; padding: 4px; display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: rgba(12,34,21,0.94); border: 1px solid rgba(227,198,106,0.38); box-shadow: 0 10px 28px rgba(6,18,11,0.4); color: #fff; user-select: none; }
.fn-deck button { display: flex; align-items: center; justify-content: center; border: 0; padding: 0; margin: 0; background: transparent; color: #fff; cursor: pointer; font: 700 15px BarlowSemiCondensed_700Bold, sans-serif; border-radius: 10px; width: 38px; height: 38px; }
.fn-deck button:hover { background: rgba(255,255,255,0.14); }
.fn-deck button:focus-visible { outline: 2px solid #E3C66A; outline-offset: 1px; }
.fn-deck button[aria-pressed="true"] { background: #C99A1E; color: #12301C; }
.fn-deck .fn-dial { cursor: grab; touch-action: none; }
.fn-deck .fn-dial:active { cursor: grabbing; }
.fn-small .fn-deck { bottom: 114px; right: 12px; }
.fn-small .fn-zoom { display: none; }
`;

export default function ViewDeck(props: {
  tilted: boolean;
  onTilt: () => void;
  bearing: number;
  onBearing: (b: number, live?: boolean) => void;
  onZoom: (by: 1 | -1) => void;
}) {
  const { tilted, bearing } = props;
  const grip = useRef<{ x: number; bearing: number; turned: boolean } | null>(null);
  return (
    <div className="fn-deck" role="group" aria-label={t.title}>
      <button type="button" aria-pressed={tilted} title={t.tilt} aria-label={t.tilt} onClick={props.onTilt}>
        3D
      </button>
      <button
        type="button"
        className="fn-dial"
        title={t.north}
        aria-label={t.north}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          grip.current = { x: e.clientX, bearing, turned: false };
        }}
        onPointerMove={(e) => {
          const held = grip.current;
          if (!held || !e.buttons) return;
          if (Math.abs(e.clientX - held.x) > 3) held.turned = true;
          if (held.turned) props.onBearing(held.bearing + (e.clientX - held.x) * 0.8, true);
        }}
        onClick={() => {
          if (!grip.current?.turned) props.onBearing(0);
          grip.current = null;
        }}
      >
        <svg width="26" height="26" viewBox="0 0 26 26" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden>
          <circle cx="13" cy="13" r="12" fill="none" stroke="rgba(227,198,106,0.5)" />
          <path d="M13 3 16.6 13H9.4Z" fill="#E3C66A" />
          <path d="M13 23 9.4 13h7.2Z" fill="#FFFFFF" opacity="0.7" />
        </svg>
      </button>
      <button type="button" className="fn-zoom" title={t.zoomIn} aria-label={t.zoomIn} onClick={() => props.onZoom(1)}>
        <Sign plus />
      </button>
      <button type="button" className="fn-zoom" title={t.zoomOut} aria-label={t.zoomOut} onClick={() => props.onZoom(-1)}>
        <Sign />
      </button>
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

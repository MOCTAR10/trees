import React from "react";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

export interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/** Same drawing rules as the Lucide icons beside them: 24-unit grid, outline, round ends. */
export function Drawing({ size = 24, color = "currentColor", strokeWidth = 1.7, children }: IconProps & { children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  );
}

/** A tall forest tree of the Congo Basin: wide crown, bare trunk, buttresses. */
export function ForestTreeIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M5.2 11.5a3.3 3.3 0 0 1-.2-6.5A4.6 4.6 0 0 1 12 3a4.6 4.6 0 0 1 7 2 3.3 3.3 0 0 1-.2 6.5Z" />
      <Path d="M10.6 11.5v5.7c0 1.9-1.1 3.2-2.9 4.1M13.4 11.5v5.7c0 1.9 1.1 3.2 2.9 4.1" />
      <Path d="M5.5 21.3h13" />
    </Drawing>
  );
}

/** The stump left by the cut, its rings and its roots. */
export function StumpIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Ellipse cx={12} cy={7.5} rx={6.8} ry={3.2} />
      <Ellipse cx={12} cy={7.5} rx={2.5} ry={0.9} />
      <Path d="M5.2 7.5v6.7c0 2.6-1.2 4.3-3.2 5.3 2.6.6 4.7.2 6.4-1 1 1.5 2.2 2.2 3.6 2.2s2.6-.7 3.6-2.2c1.7 1.2 3.8 1.6 6.4 1-2-1-3.2-2.7-3.2-5.3V7.5" />
      <Path d="M10 14.2v1.8M14.5 13.2v2" />
    </Drawing>
  );
}

/** A timber truck with its load of logs. */
export function LogTruckIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Rect x={1.5} y={4.5} width={12.5} height={4.2} rx={2.1} />
      <Rect x={1.5} y={8.7} width={12.5} height={4.2} rx={2.1} />
      <Path d="M1.5 16.5h2M8.5 16.5h7M16.5 16.5V7.5h2.8l3.2 4.4v4.6h-1" />
      <Circle cx={6} cy={17.5} r={2.3} />
      <Circle cx={18.5} cy={17.5} r={2.3} />
    </Drawing>
  );
}

/** A pile of logs seen from the end, checked on arrival. */
export function LogsReceivedIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Circle cx={6.3} cy={17} r={4.3} />
      <Circle cx={14.9} cy={17} r={4.3} />
      <Circle cx={10.6} cy={9.5} r={4.3} />
      <Path d="M6.3 17h.01M14.9 17h.01M10.6 9.5h.01" />
      <Path d="M17 5.3l2 2 3.5-4" />
    </Drawing>
  );
}

/** The circular blade of a sawmill. */
export function SawmillIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M12.0 4.8L12.6 1.4L17.1 6.9L19.9 5.0L19.2 12.0L22.6 12.6L17.1 17.1L19.0 19.9L12.0 19.2L11.4 22.6L6.9 17.1L4.1 19.0L4.8 12.0L1.4 11.4L6.9 6.9L5.0 4.1Z" />
      <Circle cx={12} cy={12} r={2.4} />
    </Drawing>
  );
}

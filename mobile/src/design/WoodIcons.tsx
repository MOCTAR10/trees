import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";

export interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/** Same drawing rules as the Lucide icons beside them: 24-unit grid, outline, round ends. */
function Drawing({ size = 24, color = "currentColor", strokeWidth = 1.7, children }: IconProps & { children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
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

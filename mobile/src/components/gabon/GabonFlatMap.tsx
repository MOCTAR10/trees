import React from "react";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { useTheme } from "../../design/ThemeProvider";
import { GabonMapProps, Point, PROVINCE_SHAPES, provinceColor, sharesOf } from "./geometry";
import { NO_PLOTS, PLOT_COLORS } from "./plots";

const trace = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join("L")}Z`;

const PATHS = PROVINCE_SHAPES.map((shape) => ({ code: shape.code, d: trace(shape.points) }));

/** Flat map of the provinces: the phone, and the browsers without WebGL. */
export default function GabonFlatMap({ values, focus, height, plots = NO_PLOTS, shown }: GabonMapProps) {
  const t = useTheme();
  const shares = sharesOf(values);
  const ordered = [...PATHS].sort((a, b) => Number(a.code === focus) - Number(b.code === focus));
  const overlay = React.useMemo(() => plots.plots.map((p) => ({ key: `${p.layer}-${p.id}`, kind: p.kind, d: p.rings.map(trace).join("") })), [plots]);
  return (
    <View style={{ height, alignSelf: "stretch" }} pointerEvents="none" testID="gabon-flat-map">
      <Svg width="100%" height="100%" viewBox="-3.05 -3.25 6.1 6.5">
        {ordered.map(({ code, d }) => (
          <Path
            key={code}
            d={d}
            fill={provinceColor(shares[code] ?? 0)}
            stroke={code === focus ? t.c.goldBright : t.c.forestDeep}
            strokeWidth={code === focus ? 0.045 : 0.025}
            strokeLinejoin="round"
          />
        ))}
        {overlay.map(({ key, kind, d }) =>
          shown?.[kind] ? (
            <Path key={key} d={d} fill={PLOT_COLORS[kind]} fillOpacity={0.16} fillRule="evenodd" stroke={PLOT_COLORS[kind]} strokeWidth={0.01} />
          ) : null,
        )}
        {shown?.units
          ? plots.sites.map(({ id, at }) => (
              <Circle key={id} cx={at[0]} cy={-at[1]} r={0.07} fill={PLOT_COLORS.units} stroke={t.c.forestDeep} strokeWidth={0.025} />
            ))
          : null}
      </Svg>
    </View>
  );
}

import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "../../design/ThemeProvider";
import { GabonMapProps, PROVINCE_SHAPES, provinceColor, sharesOf } from "./geometry";

const PATHS = PROVINCE_SHAPES.map((shape) => ({
  code: shape.code,
  d: `M${shape.points.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join("L")}Z`,
}));

/** Flat map of the provinces: the phone, and the browsers without WebGL. */
export default function GabonFlatMap({ values, focus, height }: GabonMapProps) {
  const t = useTheme();
  const shares = sharesOf(values);
  const ordered = [...PATHS].sort((a, b) => Number(a.code === focus) - Number(b.code === focus));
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
      </Svg>
    </View>
  );
}

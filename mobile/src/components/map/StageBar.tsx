import React from "react";
import { View } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";

/** Share of each stage in one band. */
export default function StageBar({ parts, height = 8 }: { parts: { color: string; n: number }[]; height?: number }) {
  const s = useStyles();
  return (
    <View style={[s.bar, { height, borderRadius: height / 2 }]}>
      {parts
        .filter((p) => p.n > 0)
        .map((p) => (
          <View key={p.color} style={{ flex: p.n, backgroundColor: p.color }} />
        ))}
    </View>
  );
}

const useStyles = makeStyles((th) => ({ bar: { flexDirection: "row", overflow: "hidden", gap: 2, backgroundColor: th.c.surface2 } }));

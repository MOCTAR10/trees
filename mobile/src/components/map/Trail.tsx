import { ChevronRight } from "lucide-react-native";
import React from "react";
import { Pressable, View } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";

/** Where the map stands, from the country to the tree: each step brings back to it. */
export default function Trail({ steps }: { steps: { key: string; label: string; press: () => void }[] }) {
  const s = useStyles();
  return (
    <View style={s.trail} testID="map-trail">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        return (
          <React.Fragment key={step.key}>
            {i ? <ChevronRight size={14} color="#A9BC98" /> : null}
            <Pressable testID={`trail-${step.key}`} onPress={step.press} accessibilityRole="button" style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.step, hovered && s.over]}>
              <Txt variant="small" bold={last} tone="onForest" numberOfLines={1} style={last ? s.last : undefined}>
                {step.label}
              </Txt>
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  trail: {
    position: "absolute",
    top: 12,
    left: 16,
    maxWidth: "76%",
    flexDirection: "row",
    alignItems: "center",
    height: 42,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: "rgba(12,34,21,0.94)",
    borderWidth: 1,
    borderColor: "rgba(227,198,106,0.38)",
  },
  step: { height: 34, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, flexShrink: 1 },
  over: { backgroundColor: "rgba(255,255,255,0.12)" },
  last: { color: "#E3C66A" },
}));

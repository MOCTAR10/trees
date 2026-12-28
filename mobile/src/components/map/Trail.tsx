import { ArrowLeft, ChevronRight } from "lucide-react-native";
import React from "react";
import { Pressable, View } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

/** Where the map stands, from the country to the tree: each step brings back to it. */
export default function Trail({ steps, next, onBack }: { steps: { key: string; label: string; press: () => void }[]; next?: string | null; onBack?: () => void }) {
  const s = useStyles();
  return (
    <View style={s.trail} testID="map-trail">
      {onBack ? (
        <Pressable testID="map-back" onPress={onBack} accessibilityRole="button" accessibilityLabel={fr.map.place.backHint} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.back, hovered && s.backOver]}>
          <ArrowLeft size={16} color="#12301C" />
          <Txt variant="small" bold style={s.backText}>
            {fr.map.place.back}
          </Txt>
        </Pressable>
      ) : null}
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        return (
          <React.Fragment key={step.key}>
            {i ? <ChevronRight size={14} color="#A9BC98" /> : null}
            <Pressable testID={`trail-${step.key}`} onPress={step.press} accessibilityRole="button" style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [s.step, (!i || last) && s.whole, hovered && s.over]}>
              <Txt variant="small" bold={last} tone="onForest" numberOfLines={1} style={last ? s.last : undefined}>
                {step.label}
              </Txt>
            </Pressable>
          </React.Fragment>
        );
      })}
      {next ? (
        <>
          <ChevronRight size={14} color="#A9BC98" />
          <Txt variant="small" style={s.next} numberOfLines={1} testID="trail-next">
            {next}
          </Txt>
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  trail: {
    position: "absolute",
    top: 12,
    left: 380,
    maxWidth: "52%",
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
  /** Long names in between are cut first. */
  whole: { flexShrink: 0 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 8, backgroundColor: "#E3C66A", marginRight: 4 },
  backOver: { backgroundColor: "#F0D98C" },
  backText: { color: "#12301C" },
  over: { backgroundColor: "rgba(255,255,255,0.12)" },
  next: { color: "#C3D0BC", paddingHorizontal: 10, flexShrink: 1 },
  last: { color: "#E3C66A" },
}));

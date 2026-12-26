import { Building2, FileText, LucideIcon, Route } from "lucide-react-native";
import React from "react";
import { Platform, Pressable, View, ViewStyle } from "react-native";

import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { haptic } from "../utils/haptics";

export type CompassView = "acteurs" | "documents" | "administrations";

const ICONS: Record<CompassView, LucideIcon> = { acteurs: Route, documents: FileText, administrations: Building2 };
const SMOOTH = (Platform.OS === "web"
  ? { transitionProperty: "background-color, border-color, box-shadow", transitionDuration: "180ms" }
  : null) as ViewStyle | null;

/** The three ways into the document compass; each tab says what it answers. */
export default function CompassTabs({ views, value, onChange }: { views: CompassView[]; value: CompassView; onChange: (view: CompassView) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.row, desktop && s.rowDesktop]} accessibilityRole="tablist" testID="compass-views">
      {views.map((view) => {
        const on = view === value;
        const Icon = ICONS[view];
        return (
          <Pressable
            key={view}
            testID={`compass-view-${view}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) haptic("select");
              onChange(view);
            }}
            style={(state) => [
              s.tab,
              desktop && s.tabDesktop,
              SMOOTH,
              (state as { hovered?: boolean }).hovered && !on && s.tabHover,
              on && s.tabOn,
            ]}
          >
            <View style={[s.icon, desktop && s.iconDesktop, on && s.iconOn]}>
              <Icon size={desktop ? 22 : 18} color={on ? theme.c.goldBright : theme.c.olive} strokeWidth={1.8} />
            </View>
            <View style={desktop ? s.text : s.textPhone}>
              <Txt variant={desktop ? "heading" : "small"} bold tone={on ? "onForest" : "ink"} style={desktop ? undefined : s.centered}>
                {fr.compass.views[view]}
              </Txt>
              {desktop ? (
                <Txt variant="small" tone="muted" style={on && s.hintOn}>
                  {fr.compass.viewHints[view]}
                </Txt>
              ) : null}
            </View>
            {on ? <View style={s.bar} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  row: { flexDirection: "row", gap: th.space.sm },
  rowDesktop: { gap: th.space.md },
  tab: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: th.space.xs,
    paddingHorizontal: th.space.xs,
    paddingVertical: th.space.sm,
    borderRadius: th.radius.lg,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    overflow: "hidden",
  },
  tabDesktop: { flexDirection: "row", gap: th.space.md, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  tabHover: { borderColor: th.c.gold, backgroundColor: th.c.surface2 },
  tabOn: { backgroundColor: th.c.forest, borderColor: th.c.forest },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft },
  iconDesktop: { width: 44, height: 44, borderRadius: 22 },
  iconOn: { backgroundColor: th.c.forestDeep, borderWidth: 1, borderColor: th.c.goldBright },
  text: { flex: 1, minWidth: 0 },
  textPhone: { alignSelf: "stretch" },
  centered: { textAlign: "center" },
  hintOn: { color: th.c.onForestMuted },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: th.c.goldBright },
}));

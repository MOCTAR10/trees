import { ChevronRight } from "lucide-react-native";
import React from "react";
import { Pressable, View } from "react-native";

import { RegistryStatus } from "../../api/client";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { ForestTreeIcon, IconProps, LogsReceivedIcon, LogTruckIcon, SawmillIcon, StumpIcon } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";
import { motion } from "../../web/DesktopFrame";

const u = fr.timber;

export const STAGES: RegistryStatus[] = ["inventorie", "abattu", "transporte", "receptionne", "transforme"];
export const STAGE_ICONS: Record<string, React.ComponentType<IconProps>> = {
  inventorie: ForestTreeIcon,
  abattu: StumpIcon,
  transporte: LogTruckIcon,
  receptionne: LogsReceivedIcon,
  transforme: SawmillIcon,
};

interface Props {
  count: (stage: RegistryStatus) => number;
  selected: RegistryStatus | null;
  onSelect: (stage: RegistryStatus) => void;
  folded: boolean;
  ready: boolean;
}

/** The path of the wood on the forest band: five steps in their order, each one filters the register. */
export default function WoodPath({ count, selected, onSelect, folded, ready }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.path, desktop ? s.pathDesktop : s.pathPhone, folded && s.pathFolded]} accessibilityLabel={u.path}>
      {STAGES.map((stage, i) => {
        const Icon = STAGE_ICONS[stage];
        const label = u.stages[stage as keyof typeof u.stages];
        const n = count(stage);
        const on = selected === stage;
        const figure = (
          <Txt variant={desktop && !folded ? "title" : "heading"} numeric tone="onForest">
            {ready ? n.toLocaleString("fr-FR") : "–"}
          </Txt>
        );
        return (
          <React.Fragment key={stage}>
            {desktop && i > 0 ? <ChevronRight size={16} color={theme.c.goldBright} strokeWidth={1.8} style={s.arrow} /> : null}
            <Pressable
              testID={`timber-stage-${stage}`}
              onPress={() => onSelect(stage)}
              accessibilityRole="button"
              accessibilityLabel={`${label} (${n})`}
              accessibilityState={{ selected: on }}
              style={(state) => [
                desktop ? s.step : s.stepPhone,
                motion("background-color", 160),
                (state as { hovered?: boolean }).hovered && s.hover,
                on && s.on,
              ]}
            >
              {!desktop && i > 0 ? <View style={s.link} /> : null}
              <View style={[s.icon, (folded || !desktop) && s.iconFolded, on && s.iconOn]}>
                <Icon size={folded || !desktop ? 17 : 21} color={on ? theme.c.forestDeep : theme.c.goldBright} strokeWidth={1.7} />
              </View>
              {desktop ? (
                <View style={s.text}>
                  {figure}
                  <Txt variant="caption" numberOfLines={1} style={on ? s.white : s.soft}>
                    {label}
                  </Txt>
                </View>
              ) : (
                <>
                  <Txt variant="small" bold={on} style={[s.flex, on ? s.white : s.soft]}>
                    {label}
                  </Txt>
                  {figure}
                </>
              )}
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

/** Where a tree stands on the path: the steps behind it are filled. */
export function StageProgress({ status }: { status: RegistryStatus }) {
  const s = useStyles();
  const at = STAGES.indexOf(status);
  return (
    <View style={s.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {STAGES.map((stage, i) => (
        <View key={stage} style={[s.pip, i <= at && s.pipOn]} />
      ))}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  white: { color: th.c.onForest },
  soft: { color: th.c.onForestMuted },
  path: { borderRadius: th.radius.md, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", backgroundColor: "rgba(255,255,255,0.05)" },
  pathDesktop: { flexDirection: "row", alignItems: "center", flexShrink: 0, padding: 6 },
  pathPhone: { padding: 4 },
  pathFolded: { paddingVertical: 0, borderColor: "transparent", backgroundColor: "transparent" },
  arrow: { opacity: 0.7, marginHorizontal: 1 },
  step: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: 6, paddingLeft: 8, paddingRight: 12, borderRadius: th.radius.sm + 2 },
  stepPhone: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 40, paddingHorizontal: th.space.sm, borderRadius: th.radius.sm + 2 },
  link: { position: "absolute", left: th.space.sm + 14, top: -6, width: 1, height: 12, backgroundColor: th.c.goldBright, opacity: 0.6 },
  hover: { backgroundColor: "rgba(255,255,255,0.08)" },
  on: { backgroundColor: "rgba(255,255,255,0.16)" },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(233,203,108,0.55)",
    backgroundColor: th.c.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  iconFolded: { width: 28, height: 28 },
  iconOn: { backgroundColor: th.c.goldBright, borderColor: th.c.goldBright },
  text: { minWidth: 0 },
  progress: { flexDirection: "row", gap: 3, width: 92 },
  pip: { flex: 1, height: 4, borderRadius: 2, backgroundColor: th.c.line },
  pipOn: { backgroundColor: th.c.olive },
}));

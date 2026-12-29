import { ArrowUpRight, BookOpen, LogOut } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";

import { EARTHRANGER_INK, EARTHRANGER_TEAL, openEarthRanger } from "../../data/earthRanger";
import {
  CheckedPapersIcon,
  WatchTowerIcon,
  EarthRangerMark,
  ForestAlertIcon,
  ForestCoinsIcon,
  ForestTitleIcon,
  LeafCompassIcon,
  MarkedLogIcon,
  OfficerIcon,
  VeinedLeafIcon,
} from "../../design/MinistryIcons";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { DomainKey } from "./shared";

const t = fr.ministry;

type Icon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Groups follow the Ministry's work; one entry per screen, none repeated elsewhere (profile: header, report: Accueil). */
export const MENU_GROUPS: { key: string; items: { key: DomainKey; icon: Icon }[] }[] = [
  { key: "acteurs", items: [{ key: "comptes", icon: OfficerIcon }] },
  {
    key: "titres",
    items: [
      { key: "titres", icon: ForestTitleIcon },
      { key: "documents", icon: CheckedPapersIcon },
    ],
  },
  {
    key: "filiere",
    items: [
      { key: "tracabilite", icon: MarkedLogIcon },
      { key: "sntbg", icon: WatchTowerIcon },
    ],
  },
  {
    key: "controle",
    items: [
      { key: "anomalies", icon: ForestAlertIcon },
      { key: "fiscal", icon: ForestCoinsIcon },
    ],
  },
  {
    key: "reference",
    items: [
      { key: "autorites", icon: LeafCompassIcon },
      { key: "especes", icon: VeinedLeafIcon },
    ],
  },
];

interface Props {
  onOpen: (key: DomainKey) => void;
  onLogout: () => void;
}

/** Everything that is not in the bottom bar, grouped like the Ministry's work. */
export default function MenuScreen({ onOpen, onLogout }: Props) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} testID="menu-screen">
      <Txt variant="title">{t.menuTitle}</Txt>
      <View style={s.group}>
        <Txt variant="label" tone="gold">
          {t.menuPilot}
        </Txt>
        <Pressable testID="menu-earthranger" onPress={openEarthRanger} accessibilityRole="link" accessibilityLabel={t.earthRanger.open} style={({ pressed }) => [s.wildlife, pressed && s.pressed]}>
          <EarthRangerMark size={38} />
          <View style={s.flex}>
            <Txt variant="small" bold>
              {t.earthRanger.label}
            </Txt>
            <Txt variant="caption" bold style={s.wildlifeAbout}>
              {t.earthRanger.about}
            </Txt>
            <Txt variant="caption" tone="muted">
              {t.earthRanger.hint}
            </Txt>
          </View>
          <ArrowUpRight size={18} color={EARTHRANGER_INK[theme.scheme]} />
        </Pressable>
      </View>
      {MENU_GROUPS.map((g) => (
        <View key={g.key} style={s.group}>
          <Txt variant="label" tone="gold">
            {t.menuGroups[g.key]}
          </Txt>
          <View style={s.grid}>
            {g.items.map(({ key, icon: Icon }) => (
              <Pressable
                key={key}
                testID={`menu-${key}`}
                onPress={() => onOpen(key)}
                accessibilityRole="button"
                style={({ pressed }) => [s.tile, pressed && s.pressed]}
              >
                <Icon size={18} color={theme.c.olive} strokeWidth={2.1} />
                <Txt variant="small" bold>
                  {t.domains[key]}
                </Txt>
                <Txt variant="caption" tone="muted">
                  {t.domainHints[key]}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Button
        testID="menu-logout"
        label={fr.common.logout}
        variant="ghost"
        onPress={onLogout}
        icon={<LogOut size={16} color={theme.c.risk} />}
      />
      <View style={s.foot}>
        <BookOpen size={14} color={theme.c.muted} />
        <Txt variant="caption" tone="muted" style={s.flex}>
          Loi 016/01 · Arrêté 001/2023 (SNTBG) · RDUE
        </Txt>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  group: { gap: th.space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  tile: {
    width: "48.5%",
    minHeight: 84,
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.md,
    gap: 3,
  },
  wildlife: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1.5,
    borderColor: EARTHRANGER_TEAL,
    padding: th.space.md,
  },
  wildlifeAbout: { color: EARTHRANGER_INK[th.scheme] },
  foot: { flexDirection: "row", alignItems: "center", gap: th.space.xs, justifyContent: "center" },
}));

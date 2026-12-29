import React from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { CompanyAreas } from "../api/client";
import { makeStyles } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { useDesktopTopTabs } from "../web/DesktopFrame";

export type CompanyTab =
  | "accueil"
  | "equipe"
  | "abattage"
  | "grumes"
  | "tracabilite"
  | "usine"
  | "documents"
  | "titres"
  | "cert"
  | "boussole"
  | "taxes"
  | "ccc"
  | "eudr"
  | "residues";

export const COMPANY_GROUPS: { key: string; tabs: CompanyTab[] }[] = [
  { key: "accueil", tabs: ["accueil", "equipe"] },
  { key: "exploitation", tabs: ["abattage", "grumes", "tracabilite", "usine"] },
  { key: "conformite", tabs: ["documents", "titres", "boussole"] },
  { key: "finances", tabs: ["taxes", "ccc", "eudr", "cert"] },
  { key: "circulaire", tabs: ["residues"] },
];

export function groupOf(tab: CompanyTab): string {
  return COMPANY_GROUPS.find((g) => g.tabs.includes(tab))?.key ?? "accueil";
}

/** Screens without object for the organisation (a sawmill fells nothing, a community has no mill). */
export function hiddenTabs(areas?: CompanyAreas | null): CompanyTab[] {
  return areas ? [...(areas.felling ? [] : (["abattage"] as const)), ...(areas.mill ? [] : (["usine"] as const))] : [];
}

interface Props {
  areas?: CompanyAreas | null;
  tab: CompanyTab;
  labels: Record<CompanyTab, string>;
  onChange: (tab: CompanyTab) => void;
  /** Desktop web: the areas are in the side menu, only the screens of the area stay here. */
  hideGroups?: boolean;
}

/** Two-level company navigation: work areas, then the screens of the area. */
export default function CompanyNav({ areas, tab, labels, onChange, hideGroups }: Props) {
  const s = useStyles();
  const group = groupOf(tab);
  const hidden = hiddenTabs(areas);
  const tabs = (COMPANY_GROUPS.find((g) => g.key === group)?.tabs ?? []).filter((k) => !hidden.includes(k));
  const inTopBar = useDesktopTopTabs(
    hideGroups ? tabs.map((k) => ({ key: k, label: labels[k], active: k === tab, onPress: () => onChange(k) })) : null,
  );
  if (hideGroups && (tabs.length < 2 || inTopBar)) return null;
  return (
    <View style={s.wrap}>
      {hideGroups ? null : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
        {COMPANY_GROUPS.map((g) => {
          const on = g.key === group;
          return (
            <Pressable
              key={g.key}
              testID={`company-group-${g.key}`}
              onPress={() => onChange(g.tabs.find((k) => !hidden.includes(k)) ?? g.tabs[0])}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[s.group, on && s.groupOn]}
            >
              <Txt variant="small" bold tone={on ? "onOlive" : "muted"}>
                {fr.companySpace.groups[g.key]}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      )}
      {tabs.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.subRow}>
          {tabs.map((k) => {
            const on = k === tab;
            return (
              <Pressable
                key={k}
                testID={`company-tab-${k}`}
                onPress={() => onChange(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[s.sub, on && s.subOn]}
              >
                <Txt variant="caption" bold={on} tone={on ? "olive" : "muted"}>
                  {labels[k]}
                </Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  wrap: { backgroundColor: th.c.surface, borderBottomWidth: 1, borderBottomColor: th.c.line },
  row: { paddingHorizontal: th.space.md, paddingVertical: th.space.sm, gap: th.space.xs },
  group: {
    minHeight: 34,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  groupOn: { backgroundColor: th.c.olive },
  subRow: { flexDirection: "row", paddingHorizontal: th.space.md, gap: th.space.md },
  sub: { paddingVertical: th.space.sm, borderBottomWidth: 2, borderBottomColor: "transparent" },
  subOn: { borderBottomColor: th.c.gold },
}));

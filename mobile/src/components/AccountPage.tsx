import React from "react";
import { ScrollView, View } from "react-native";

import { useDesktop, useDesktopBleed } from "../design/layout";
import { makeStyles } from "../design/ThemeProvider";
import { ScreenHeader, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { BAND_LIGHT, BAND_RULE } from "../screens/ministry/SectionHead";
import { CONTENT_MAX_WIDTH, useDesktopTopTabs } from "../web/DesktopFrame";

export type AccountKey = "profile" | "glossary" | "about";

const PAGES: { key: AccountKey; label: string }[] = [
  { key: "profile", label: fr.profile.title },
  { key: "glossary", label: fr.glossary.title },
  { key: "about", label: fr.about.title },
];

export const accountTitle = (key: string): string => PAGES.find((p) => p.key === key)?.label ?? fr.profile.account;

/** The three pages behind the name at the top: tabs of the top bar on the desktop, a title band on the phone. */
export default function AccountPage({
  page,
  onBack,
  onOpen,
  testID,
  children,
}: {
  page: AccountKey;
  onBack: () => void;
  onOpen?: (page: AccountKey) => void;
  testID?: string;
  children: React.ReactNode;
}) {
  const s = useStyles();
  useDesktopBleed();
  const inTopBar = useDesktopTopTabs(PAGES.map((p) => ({ ...p, active: p.key === page, onPress: () => onOpen?.(p.key) })));
  return (
    <View style={s.screen} testID={testID}>
      {inTopBar ? null : (
        <ScreenHeader
          eyebrow={page === "profile" ? fr.header.ministry : fr.profile.account}
          title={accountTitle(page)}
          onBack={onBack}
          backLabel={fr.history.back}
        />
      )}
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

/** Forest band opening an account page. */
export function AccountBand({
  mark,
  eyebrow,
  title,
  titleTestID,
  children,
  right,
}: {
  mark?: React.ReactNode;
  eyebrow?: string;
  title: string;
  titleTestID?: string;
  children?: React.ReactNode;
  right?: React.ReactNode;
}) {
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={s.band}>
      <View style={[s.bandInner, desktop && s.bandDesktop, BAND_LIGHT]}>
        {mark}
        <View style={s.flex}>
          {eyebrow ? (
            <Txt variant="label" style={s.gold}>
              {eyebrow}
            </Txt>
          ) : null}
          <Txt variant="title" tone="onForest" accessibilityRole="header" testID={titleTestID}>
            {title}
          </Txt>
          {children}
        </View>
        {right}
      </View>
      <View style={[s.rule, BAND_RULE]} />
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.lg,
    alignSelf: "center",
    padding: th.space.lg,
    paddingBottom: 56,
    gap: th.space.lg,
  },
  band: { borderRadius: th.radius.lg, overflow: "hidden", backgroundColor: th.c.forestDeep },
  bandInner: { flexDirection: "row", alignItems: "center", gap: th.space.lg, padding: th.space.lg },
  bandDesktop: { paddingHorizontal: th.space.xl, paddingVertical: th.space.xl },
  rule: { backgroundColor: th.c.gold },
  flex: { flex: 1, minWidth: 0, gap: th.space.xs },
  gold: { color: th.c.goldBright },
}));

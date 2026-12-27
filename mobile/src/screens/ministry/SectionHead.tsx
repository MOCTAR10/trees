import { ChevronRight } from "lucide-react-native";
import React from "react";
import { Pressable, View, ViewStyle } from "react-native";

import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";

/** Soft light of the forest band (browser only: React Native has no CSS gradients). */
export const BAND_LIGHT = {
  backgroundImage: "radial-gradient(60% 90% at 70% 45%, rgba(92,122,66,0.42), rgba(92,122,66,0) 70%)",
} as ViewStyle;

/** Gold edge of the band, fading at both ends. */
export const BAND_RULE = {
  height: 3,
  backgroundImage: "linear-gradient(90deg, rgba(201,154,30,0.15), #C99A1E 22%, #E9CB6C 50%, #C99A1E 78%, rgba(201,154,30,0.15))",
} as ViewStyle;

const HEAD_FADE = {
  backgroundImage: "linear-gradient(90deg, rgba(201,154,30,0.6), rgba(201,154,30,0) 70%)",
} as ViewStyle;

/** Title of a section of the page, on a rule, with its link at the end. */
export default function SectionHead({ title, action, onAction, testID, children }: { title: string; children?: React.ReactNode; action?: string; onAction?: () => void; testID?: string }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={s.head}>
      <View style={s.headMark} />
      <Txt variant="title" accessibilityRole="header" numberOfLines={1} style={children ? { flexShrink: 0 } : undefined}>
        {title}
      </Txt>
      {children}
      <View style={[s.headRule, desktop && HEAD_FADE]} />
      {action ? (
        <Pressable testID={testID} onPress={onAction} accessibilityRole="button" accessibilityLabel={`${action} : ${title}`} hitSlop={8} style={s.link}>
          <Txt variant="small" tone="olive" bold>
            {action}
          </Txt>
          <ChevronRight size={16} color={theme.c.olive} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  head: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 36 },
  headMark: { width: 8, height: 8, borderRadius: 1, backgroundColor: th.c.gold, transform: [{ rotate: "45deg" }] },
  headRule: { flex: 1, height: 1, backgroundColor: th.c.line },
  link: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 32 },
}));

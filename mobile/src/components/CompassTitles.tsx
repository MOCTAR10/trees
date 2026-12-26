import { CircleCheck } from "lucide-react-native";
import React from "react";
import { Platform, Pressable, View, ViewStyle } from "react-native";

import type { DocumentCompass } from "../api/client";
import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { haptic } from "../utils/haptics";

const t = fr.compass;
const SMOOTH = (Platform.OS === "web"
  ? { transitionProperty: "background-color, border-color", transitionDuration: "180ms" }
  : null) as ViewStyle | null;

type Circuit = DocumentCompass["actors"][number]["circuits"][number];

/** Choice of the forest title: its full name, who it is for and the length of its path. */
export default function CompassTitles({
  circuits,
  value,
  own,
  onChange,
}: {
  circuits: Circuit[];
  value: string | null;
  own: string[];
  onChange: (title: string) => void;
}) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.row, desktop && s.rowDesktop]} accessibilityRole="tablist" testID="compass-titles">
      {circuits.map((c) => {
        const code = c.title_type ?? "";
        const on = code === (value ?? "");
        const info = t.titles[code];
        const documents = c.stages.reduce((n, stage) => n + stage.documents.length, 0);
        return (
          <Pressable
            key={code}
            testID={`compass-title-${code}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) haptic("select");
              onChange(code);
            }}
            style={(state) => [
              s.card,
              desktop && s.flex,
              SMOOTH,
              (state as { hovered?: boolean }).hovered && !on && s.cardHover,
              on && s.cardOn,
            ]}
          >
            <View style={s.head}>
              <View style={[s.code, on && s.codeOn]}>
                <Txt variant="heading" tone={on ? "onOlive" : "olive"}>
                  {code}
                </Txt>
              </View>
              {own.includes(code) ? <Pill tone="gold" label={t.ownTitle} /> : null}
              <View style={s.flex} />
              {on ? <CircleCheck size={22} color={theme.c.olive} /> : <View style={s.radio} />}
            </View>
            {info ? (
              <Txt variant="body" bold>
                {info.name}
              </Txt>
            ) : null}
            {info ? (
              <Txt variant="small" tone="muted">
                {info.text}
              </Txt>
            ) : null}
            <View style={s.foot}>
              <Txt variant="caption" bold tone="olive">
                {t.pathLength(c.stages.length, documents)}
              </Txt>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  row: { gap: th.space.sm },
  rowDesktop: { flexDirection: "row", gap: th.space.md },
  flex: { flex: 1, minWidth: 0 },
  card: {
    gap: th.space.xs,
    padding: th.space.lg,
    borderRadius: th.radius.lg,
    borderWidth: 2,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  cardHover: { borderColor: th.c.gold },
  cardOn: { borderColor: th.c.olive, backgroundColor: th.c.oliveSoft },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.sm, marginBottom: th.space.xs },
  code: { paddingHorizontal: th.space.md, paddingVertical: 4, borderRadius: th.radius.md, backgroundColor: th.c.oliveSoft },
  codeOn: { backgroundColor: th.c.olive },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: th.c.line },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    marginTop: "auto",
    paddingTop: th.space.sm,
  },
}));

import { Compass } from "lucide-react-native";
import React from "react";
import { View } from "react-native";

import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Txt } from "../design/ui";

/** Opening band of the document compass: what the page answers, in one line and one sentence. */
export default function CompassHero({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.band, desktop && s.bandDesktop]}>
      <View style={s.flex}>
        {desktop ? null : (
          <Txt variant="label" style={s.eyebrow}>
            {eyebrow}
          </Txt>
        )}
        <Txt variant="title" tone="onForest" accessibilityRole="header">
          {title}
        </Txt>
        <Txt variant="small" style={s.text}>
          {text}
        </Txt>
      </View>
      <View style={s.seal}>
        <Compass size={24} color={theme.c.goldBright} strokeWidth={1.5} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  band: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    backgroundColor: th.c.forestDeep,
    borderRadius: th.radius.lg,
    borderBottomWidth: 3,
    borderBottomColor: th.c.gold,
    padding: th.space.lg,
  },
  bandDesktop: { paddingHorizontal: th.space.xl },
  flex: { flex: 1, minWidth: 0, gap: th.space.xs },
  eyebrow: { color: th.c.goldBright },
  text: { color: th.c.onForestMuted },
  seal: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
}));

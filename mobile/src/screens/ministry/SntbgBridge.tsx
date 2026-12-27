import { ChevronDown, ChevronUp } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, View } from "react-native";

import { useDesktop } from "../../design/layout";
import { WatchTowerIcon } from "../../design/MinistryIcons";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const t = fr.sntbg;

/** What the page is for, in one line; three short steps unfold. */
export default function SntbgBridge({ connected, legalRef }: { connected: boolean; legalRef?: string }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <Card style={s.card}>
      <View style={s.row}>
        <View style={s.seal}>
          <WatchTowerIcon size={24} color={theme.c.goldBright} strokeWidth={1.6} />
        </View>
        <View style={s.flex}>
          <View style={s.title}>
            <Txt variant="heading">{t.purpose}</Txt>
            {connected ? null : <Pill label={t.simulatedData} tone="neutral" />}
          </View>
          <Txt variant="small" tone="muted">
            {t.purposeHint}
          </Txt>
        </View>
      </View>
      <Pressable testID="sntbg-help" onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.help}>
        <Txt variant="small" bold tone="olive">
          {t.help}
        </Txt>
        <Chevron size={16} color={theme.c.olive} />
      </Pressable>
      {open ? (
        <View style={s.steps} testID="sntbg-help-text">
          <View style={[s.columns, desktop && s.columnsWide]}>
            {t.steps.map((step) => (
              <View key={step.title} style={[s.step, desktop && s.flex]}>
                <Txt variant="small" bold>
                  {step.title}
                </Txt>
                <Txt variant="small" tone="muted">
                  {step.text}
                </Txt>
              </View>
            ))}
          </View>
          <Txt variant="caption" tone="muted">
            {[t.api, legalRef && `${t.legal} ${legalRef}.`].filter(Boolean).join(" ")}
          </Txt>
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  card: { padding: th.space.lg, gap: th.space.sm, borderRadius: th.radius.md },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  seal: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: th.c.forest },
  title: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  help: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, minHeight: 32 },
  steps: { gap: th.space.md, paddingTop: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  columns: { gap: th.space.md },
  columnsWide: { flexDirection: "row", gap: th.space.xl },
  step: { gap: 2 },
}));

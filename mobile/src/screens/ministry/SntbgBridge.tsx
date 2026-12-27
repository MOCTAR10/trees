import { ChevronDown, ChevronUp } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, View } from "react-native";

import { useDesktop } from "../../design/layout";
import { GabonIcon } from "../../design/MinistryIcons";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Pill, Txt } from "../../design/ui";
import { ForestTreeIcon, IconProps } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";

const t = fr.sntbg;

interface Props {
  connected: boolean;
  legalRef?: string;
  action: React.ReactNode;
  children?: React.ReactNode;
}

function Seal({ Icon }: { Icon: React.ComponentType<IconProps> }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <View style={s.seal}>
      <Icon size={22} color={theme.c.goldBright} strokeWidth={1.6} />
    </View>
  );
}

/** The gateway in one line: our side, the SNTBG, and whether they are linked; the steps unfold. */
export default function SntbgBridge({ connected, legalRef, action, children }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <Card style={s.card}>
      <View style={[s.main, desktop && s.row]}>
        <View style={s.link} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Seal Icon={ForestTreeIcon} />
          <View style={[s.line, !connected && s.dashed]} />
          <Seal Icon={GabonIcon} />
        </View>
        <View style={[s.text, desktop && s.flex]}>
          <View style={s.title}>
            <Txt variant="heading">{connected ? t.connectedTitle : t.notConnectedTitle}</Txt>
            {connected ? null : <Pill label={t.simulatedData} tone="neutral" />}
          </View>
          <Txt variant="small" tone="muted">
            {connected ? t.connectedHint : t.notConnectedHint}
          </Txt>
        </View>
        {action}
      </View>
      {children}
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
          {legalRef ? (
            <Txt variant="caption" tone="muted">
              {`${t.legal} ${legalRef}`}
            </Txt>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  card: { padding: th.space.lg, gap: th.space.sm, borderRadius: th.radius.md },
  main: { gap: th.space.md },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  link: { flexDirection: "row", alignItems: "center", gap: 6 },
  seal: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: th.c.forest },
  line: { width: 44, height: 0, borderTopWidth: 2, borderColor: th.c.gold },
  dashed: { borderStyle: "dashed" },
  text: { gap: 2 },
  title: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  help: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, minHeight: 32 },
  steps: { gap: th.space.md, paddingTop: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  columns: { gap: th.space.md },
  columnsWide: { flexDirection: "row", gap: th.space.xl },
  step: { gap: 2 },
}));

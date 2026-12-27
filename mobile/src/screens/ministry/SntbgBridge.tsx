import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, View } from "react-native";

import { useDesktop } from "../../design/layout";
import { FootbridgeIcon, GabonIcon } from "../../design/MinistryIcons";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Pill, Txt } from "../../design/ui";
import { ForestTreeIcon, IconProps } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";

const t = fr.sntbg.bridge;

interface Props {
  connected: boolean;
  legalRef?: string;
  /** Meaning of each figure of the page, with its colour on the band. */
  figures: { key: string; label: string; meaning: string; color: string }[];
  actions: React.ReactNode;
  children?: React.ReactNode;
}

function Bank({ Icon, title, role, gold }: { Icon: React.ComponentType<IconProps>; title: string; role: string; gold?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <View style={s.bank}>
      <View style={[s.seal, gold && s.sealGold]}>
        <Icon size={24} color={theme.c.goldBright} strokeWidth={1.6} />
      </View>
      <View style={s.flex}>
        <Txt variant="heading">{title}</Txt>
        <Txt variant="caption" tone="muted">
          {role}
        </Txt>
      </View>
    </View>
  );
}

function Way({ out, title, what, live }: { out: boolean; title: string; what: string; live: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const Arrow = out ? ArrowRight : ArrowLeft;
  const color = out ? theme.c.olive : theme.c.gold;
  const line = <View style={[s.line, { borderColor: color }, !live && s.dashed]} />;
  return (
    <View style={s.way}>
      <Txt variant="small" style={s.center}>
        <Txt variant="small" bold>
          {title}
        </Txt>
        {` ${what}`}
      </Txt>
      <View style={s.arrow}>
        {out ? line : null}
        <Arrow size={16} color={color} strokeWidth={2} />
        {out ? null : line}
      </View>
    </View>
  );
}

/** The gateway at a glance: who holds what, what leaves, what comes back; the details unfold. */
export default function SntbgBridge({ connected, legalRef, figures, actions, children }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <Card style={s.card}>
      <View style={[s.banks, desktop && s.row]}>
        <Bank Icon={ForestTreeIcon} title={t.us} role={t.usRole} />
        <View style={[s.deck, desktop && s.deckWide]}>
          <Way out title={t.out} what={t.outWhat} live={connected} />
          <View style={s.state}>
            <FootbridgeIcon size={18} color={theme.c.muted} strokeWidth={1.7} />
            <Pill label={connected ? fr.sntbg.connected : fr.sntbg.notConnected} tone={connected ? "ok" : "neutral"} />
          </View>
          <Way out={false} title={t.back} what={t.backWhat} live={connected} />
        </View>
        <Bank Icon={GabonIcon} title={t.them} role={t.themRole} gold />
      </View>

      <View style={[s.foot, desktop && s.row]}>
        <View style={desktop ? s.flex : null}>
          <Txt variant="small">{connected ? fr.sntbg.connectedHint : fr.sntbg.notConnectedHint}</Txt>
          <Pressable testID="sntbg-help" onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.help}>
            <Txt variant="small" bold tone="olive">
              {t.help}
            </Txt>
            <Chevron size={16} color={theme.c.olive} />
          </Pressable>
        </View>
        {actions}
      </View>
      {children}

      {open ? (
        <View style={s.details} testID="sntbg-help-text">
          <View style={[s.group, desktop && s.columns]}>
            {t.steps(connected).map((step, i) => (
              <View key={step.title} style={[s.step, desktop && s.flex]}>
                <View style={s.number}>
                  <Txt variant="small" bold numeric tone="olive">
                    {String(i + 1)}
                  </Txt>
                </View>
                <View style={s.flex}>
                  <Txt variant="small" bold>
                    {step.title}
                  </Txt>
                  <Txt variant="small" tone="muted">
                    {step.text}
                  </Txt>
                </View>
              </View>
            ))}
          </View>
          <View style={s.group}>
            <Txt variant="label" tone="gold">
              {t.figures}
            </Txt>
            <View style={[s.group, desktop && s.grid]}>
              {figures.map((f) => (
                <View key={f.key} style={[s.figure, desktop && s.half]}>
                  <View style={[s.dot, { backgroundColor: f.color }]} />
                  <Txt variant="small" style={s.flex}>
                    <Txt variant="small" bold>
                      {f.label}
                    </Txt>
                    {` : ${f.meaning}`}
                  </Txt>
                </View>
              ))}
            </View>
          </View>
          <View style={s.rule}>
            <ShieldCheck size={18} color={theme.c.olive} strokeWidth={1.8} />
            <View style={s.flex}>
              <Txt variant="small">{fr.sntbg.official}</Txt>
              <Txt variant="caption" tone="muted">
                {legalRef}
              </Txt>
            </View>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center" },
  center: { textAlign: "center" },
  card: { padding: th.space.lg, gap: th.space.md, borderRadius: th.radius.md },
  banks: { gap: th.space.lg },
  bank: { flexDirection: "row", alignItems: "center", gap: th.space.md, flexShrink: 1, flexBasis: "auto", maxWidth: 270 },
  seal: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: th.c.forest, borderWidth: 1, borderColor: "transparent" },
  sealGold: { borderColor: th.c.gold },
  deck: { gap: th.space.xs },
  deckWide: { flex: 1.4, minWidth: 0 },
  way: { gap: 2 },
  arrow: { flexDirection: "row", alignItems: "center" },
  line: { flex: 1, height: 0, borderTopWidth: 2 },
  dashed: { borderStyle: "dashed" },
  state: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: th.space.sm },
  foot: { gap: th.space.md, paddingTop: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  help: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, minHeight: 32 },
  details: { gap: th.space.lg, paddingTop: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  group: { gap: th.space.sm },
  columns: { flexDirection: "row", gap: th.space.xl },
  step: { flexDirection: "row", gap: th.space.sm },
  number: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: th.c.gold },
  figure: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  half: { width: "48%" },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: th.c.line },
  rule: { flexDirection: "row", gap: th.space.sm },
}));

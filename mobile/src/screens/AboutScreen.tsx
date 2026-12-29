import Constants from "expo-constants";
import { Building2, ChevronDown, ChevronUp, Globe, Landmark, LucideIcon, Phone, TreePine } from "lucide-react-native";
import React, { useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";

import AccountPage, { AccountBand, AccountKey } from "../components/AccountPage";
import { AUDIENCE, FAQ_GROUPS, RULES, SNTBG_MODULES, SNTBG_SYNERGY, TEXTS } from "../data/about";
import { CardGrid, SplitPane } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Pill, Segmented, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import Panel from "./ministry/Panel";

const SEAL = require("../../assets/leaf_logo.jpg");
const GREEN_LEAVES = require("../../assets/greenleave_logo.png");
const t = fr.about;
const BLUE = "#4664B2";
const AUDIENCE_ICONS: Record<string, LucideIcon> = { admin: Landmark, company: Building2, operator: TreePine };

type Tab = "about" | "texts" | "faq";

export default function AboutScreen({ onBack, onOpen }: { onBack: () => void; onOpen?: (page: AccountKey) => void }) {
  const s = useStyles();
  const [tab, setTab] = useState<Tab>("about");

  return (
    <AccountPage page="about" onBack={onBack} onOpen={onOpen} testID="about-screen">
      <AccountBand
        eyebrow={fr.header.ministry}
        title={fr.appTitle}
        mark={<Image source={SEAL} style={s.seal} resizeMode="contain" accessibilityLabel={fr.header.ministry} />}
      >
        <Txt variant="small" style={s.soft}>
          {t.band}
        </Txt>
        <Txt variant="caption" style={s.soft}>
          {`${t.version(Constants.expoConfig?.version ?? "—")} · ${t.pilot}`}
        </Txt>
      </AccountBand>
      <View style={s.tabs}>
        <Segmented
          testID="about-tabs"
          options={[
            { key: "about", label: t.tabAbout },
            { key: "texts", label: t.tabTexts },
            { key: "faq", label: t.tabFaq },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === "about" ? <Presentation /> : tab === "texts" ? <Texts /> : <Questions />}
    </AccountPage>
  );
}

function Presentation() {
  const s = useStyles();
  const theme = useTheme();
  const main = (
    <>
      <Panel title={t.forWhom} padded={false}>
        {AUDIENCE.map((who, i) => {
          const Icon = AUDIENCE_ICONS[who.key];
          return (
            <View key={who.key} style={[s.row, i > 0 && s.ruled]}>
              <View style={s.disc}>
                <Icon size={20} color={theme.c.olive} strokeWidth={1.7} />
              </View>
              <Lines title={who.title} body={who.body} />
            </View>
          );
        })}
      </Panel>
      <Panel title={SNTBG_SYNERGY.title} testID="about-sntbg">
        <Txt variant="small">{SNTBG_SYNERGY.intro}</Txt>
        <View style={s.pills}>
          {SNTBG_MODULES.map((m) => (
            <Pill key={m} label={m} />
          ))}
        </View>
        {SNTBG_SYNERGY.points.map((point) => (
          <View key={point.label} style={s.point}>
            <View style={s.pointMark} />
            <Lines title={point.label} body={point.body} />
          </View>
        ))}
        <Txt variant="caption" tone="olive" bold>
          {SNTBG_SYNERGY.pilot}
        </Txt>
      </Panel>
      <Panel title={t.rules} padded={false}>
        {RULES.map((rule, i) => (
          <View key={rule.title} style={[s.row, i > 0 && s.ruled]}>
            <Lines title={rule.title} body={rule.body} />
          </View>
        ))}
      </Panel>
    </>
  );
  return <SplitPane gap={theme.space.lg} sideWidth={360} main={main} side={<Maker />} />;
}

function Lines({ title, body }: { title: string; body: string }) {
  const s = useStyles();
  return (
    <View style={s.lines}>
      <Txt bold>{title}</Txt>
      <Txt variant="small" tone="muted">
        {body}
      </Txt>
    </View>
  );
}

function Maker() {
  const s = useStyles();
  const theme = useTheme();
  return (
    <>
      <View style={s.maker} testID="about-maker">
        <Image source={GREEN_LEAVES} style={s.makerLogo} resizeMode="contain" accessibilityLabel={t.company} />
        <Txt variant="label" style={s.gold}>
          {t.builtBy}
        </Txt>
        <Txt variant="title" tone="onForest" style={s.center}>
          {t.company}
        </Txt>
        <Txt variant="small" style={[s.soft, s.center]}>
          {t.builtByNote}
        </Txt>
      </View>
      <Panel title={t.teamTitle} padded={false} testID="about-team">
        {t.contacts.map((c, i) => (
          <Pressable
            key={c.name}
            testID={`contact-${c.name.split(" ")[0].toLowerCase()}`}
            accessibilityRole="button"
            accessibilityLabel={t.call(c.name)}
            onPress={() => void Linking.openURL(`tel:${c.phone.replace(/\s/g, "")}`)}
            style={(state) => [s.row, i > 0 && s.ruled, (state as { hovered?: boolean }).hovered && s.hover, state.pressed && s.pressed]}
          >
            <View style={[s.avatar, { backgroundColor: c.accent === "gold" ? theme.c.goldInk : BLUE }]}>
              <Txt bold style={s.avatarText}>
                {c.name.split(" ").map((w) => w[0]).join("")}
              </Txt>
            </View>
            <View style={s.lines}>
              <Txt bold>{c.name}</Txt>
              <Txt variant="small" tone="olive" bold>
                {c.role}
              </Txt>
              {c.detail ? (
                <Txt variant="caption" tone="muted">
                  {c.detail}
                </Txt>
              ) : null}
              <View style={s.phone}>
                <Phone size={14} color={theme.c.goldInk} />
                <Txt variant="small" bold numeric>
                  {c.phone}
                </Txt>
              </View>
            </View>
          </Pressable>
        ))}
        <Pressable
          testID="link-web"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(t.webUrl)}
          style={(state) => [s.row, s.ruled, (state as { hovered?: boolean }).hovered && s.hover, state.pressed && s.pressed]}
        >
          <Globe size={18} color={theme.c.olive} />
          <Txt variant="small" bold tone="olive">
            {t.webApp}
          </Txt>
        </Pressable>
      </Panel>
    </>
  );
}

function Texts() {
  const s = useStyles();
  return (
    <>
      <Txt variant="small" tone="muted">
        {t.textsIntro}
      </Txt>
      <CardGrid minColumnWidth={340} testID="about-texts">
        {TEXTS.map((group) => (
          <Panel key={group.group} title={group.group} padded={false}>
            {group.items.map((item, i) => (
              <View key={item.title} style={[s.row, i > 0 && s.ruled]}>
                <Lines title={item.title} body={item.about} />
              </View>
            ))}
          </Panel>
        ))}
      </CardGrid>
      <Txt variant="caption" tone="muted">
        {t.textsNote}
      </Txt>
    </>
  );
}

function Questions() {
  const s = useStyles();
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(0);
  let index = -1;
  return (
    <CardGrid maxColumns={2} minColumnWidth={420}>
      {FAQ_GROUPS.map((group) => (
        <Panel key={group.title} title={group.title} padded={false}>
          {group.items.map((item, n) => {
            const i = ++index;
            const on = open === i;
            return (
              <View key={item.q} style={n > 0 && s.ruled}>
                <Pressable
                  testID={`faq-${i}`}
                  onPress={() => setOpen(on ? null : i)}
                  style={(state) => [s.row, (state as { hovered?: boolean }).hovered && s.hover]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: on }}
                >
                  <Txt bold tone={on ? "olive" : "ink"} style={s.flex}>
                    {item.q}
                  </Txt>
                  {on ? <ChevronUp size={18} color={theme.c.olive} /> : <ChevronDown size={18} color={theme.c.muted} />}
                </Pressable>
                {on ? (
                  <Txt variant="small" tone="muted" style={s.answer}>
                    {item.a}
                  </Txt>
                ) : null}
              </View>
            );
          })}
        </Panel>
      ))}
    </CardGrid>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  tabs: { width: "100%", maxWidth: 620 },
  seal: { width: 84, height: 56, borderRadius: 6 },
  soft: { color: th.c.onForestMuted },
  gold: { color: th.c.goldBright },
  center: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 52, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  ruled: { borderTopWidth: 1, borderTopColor: th.c.line },
  hover: { backgroundColor: th.c.surface2 },
  pressed: { opacity: 0.75 },
  lines: { flex: 1, minWidth: 0, gap: 2 },
  disc: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: th.space.xs },
  point: { flexDirection: "row", gap: th.space.md },
  pointMark: { width: 3, borderRadius: 2, backgroundColor: th.c.gold },
  maker: {
    alignItems: "center",
    gap: th.space.xs,
    padding: th.space.lg,
    borderRadius: th.radius.md,
    borderWidth: 1.5,
    borderColor: th.c.gold,
    backgroundColor: th.c.forestDeep,
  },
  makerLogo: { width: "100%", maxWidth: 260, height: 130, borderRadius: 12, backgroundColor: "#FFFFFF", marginBottom: th.space.sm },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#FFFFFF" },
  phone: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  answer: { paddingHorizontal: th.space.lg, paddingBottom: th.space.lg },
}));

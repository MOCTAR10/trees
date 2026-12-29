import { BookOpen, Search, X } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import AccountPage, { AccountBand, AccountKey } from "../components/AccountPage";
import { FILE_FLOW, FlowStep, GLOSSARY, GlossaryEntry, LOG_LIFECYCLE, MORE_FLOWS, WORK_MODES } from "../data/glossary";
import { CardGrid, useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Bullet, Card, EmptyState, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { normalize } from "../utils/text";
import { Chip } from "./ministry/FormSheet";
import Panel from "./ministry/Panel";

const t = fr.glossary;
const ALL = "all";
const FLOWS = "flows";
const TOTAL = GLOSSARY.reduce((n, section) => n + section.entries.length, 0);

const VIEWS: { key: string; label: string; count: number }[] = [
  { key: ALL, label: t.all, count: TOTAL },
  ...GLOSSARY.map((section) => ({ key: section.key, label: section.title, count: section.entries.length })),
  { key: FLOWS, label: t.flows, count: MORE_FLOWS.length + 3 },
];

interface Props {
  onBack: () => void;
  onOpen?: (page: AccountKey) => void;
}

export default function GlossaryScreen({ onBack, onOpen }: Props) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const [view, setView] = useState(ALL);
  const [query, setQuery] = useState("");
  const q = normalize(query.trim());

  const sections = useMemo(
    () =>
      GLOSSARY.filter((section) => q || view === ALL || section.key === view)
        .map((section) => ({
          ...section,
          entries: q ? section.entries.filter((e) => normalize([e.term, e.name, e.definition, e.ref].filter(Boolean).join(" ")).includes(q)) : section.entries,
        }))
        .filter((section) => section.entries.length > 0),
    [q, view],
  );
  const found = sections.reduce((n, section) => n + section.entries.length, 0);
  const choose = (key: string) => {
    setQuery("");
    setView(key);
  };
  const current = q ? null : view;

  const search = (
    <View style={s.search}>
      <Search size={18} color={theme.c.muted} />
      <TextInput
        testID="glossary-search"
        style={s.input}
        placeholder={t.search}
        accessibilityLabel={t.search}
        placeholderTextColor={theme.c.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />
      {query ? (
        <Pressable testID="glossary-clear" onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel={t.clear} hitSlop={10}>
          <X size={18} color={theme.c.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  const content =
    current === FLOWS ? (
      <Flows />
    ) : found === 0 ? (
      <EmptyState message={t.noResult} />
    ) : (
      <>
        {q ? (
          <Txt variant="small" tone="muted" testID="glossary-count">
            {t.results(found)}
          </Txt>
        ) : null}
        {sections.map((section) => (
          <Panel key={section.key} title={section.title} padded={false}>
            {section.entries.map((entry, i) => (
              <Term key={entry.term} entry={entry} ruled={i > 0} />
            ))}
          </Panel>
        ))}
      </>
    );

  return (
    <AccountPage page="glossary" onBack={onBack} onOpen={onOpen} testID="glossary-screen">
      {desktop ? (
        <AccountBand
          title={t.bandTitle}
          mark={
            <View style={s.seal}>
              <BookOpen size={24} color={theme.c.goldBright} strokeWidth={1.5} />
            </View>
          }
        >
          <Txt variant="small" style={s.soft}>
            {t.band}
          </Txt>
        </AccountBand>
      ) : null}
      {desktop ? (
        <View style={s.desk}>
          <View style={s.side}>
            {search}
            <Card style={s.nav} testID="glossary-views">
              {VIEWS.map((v) => (
                <Pressable
                  key={v.key}
                  testID={`glossary-view-${v.key}`}
                  onPress={() => choose(v.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: current === v.key }}
                  style={(state) => [s.navRow, v.key === FLOWS && s.ruled, (state as { hovered?: boolean }).hovered && s.hover, current === v.key && s.on]}
                >
                  <Txt variant="small" bold={current === v.key} style={s.flex}>
                    {v.label}
                  </Txt>
                  <Txt variant="small" numeric tone="muted">
                    {String(v.count)}
                  </Txt>
                </Pressable>
              ))}
            </Card>
          </View>
          <View style={s.main}>{content}</View>
        </View>
      ) : (
        <>
          {search}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsRow} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled" testID="glossary-views">
            {[VIEWS[0], VIEWS[VIEWS.length - 1], ...VIEWS.slice(1, -1)].map((v) => (
              <Chip key={v.key} testID={`glossary-view-${v.key}`} label={v.label} on={current === v.key} onPress={() => choose(v.key)} />
            ))}
          </ScrollView>
          {content}
          {current === FLOWS ? null : (
            <Txt variant="caption" tone="muted">
              {t.band}
            </Txt>
          )}
        </>
      )}
    </AccountPage>
  );
}

function Term({ entry, ruled }: { entry: GlossaryEntry; ruled: boolean }) {
  const s = useStyles();
  const desktop = useDesktop();
  const ref = entry.ref ? (
    <Txt variant="caption" tone="gold" style={desktop ? s.ref : undefined}>
      {entry.ref}
    </Txt>
  ) : desktop ? (
    <View style={s.ref} />
  ) : null;
  return (
    <View style={[desktop ? s.row : s.stack, ruled && s.ruled]} testID={`glossary-term-${entry.term}`}>
      <Txt bold tone="olive" style={desktop ? s.term : undefined}>
        {entry.term}
      </Txt>
      <View style={desktop ? s.words : s.wordsPhone}>
        {entry.name ? (
          <Txt variant="small" bold>
            {entry.name}
          </Txt>
        ) : null}
        <Txt variant="small" tone={entry.name ? "muted" : "ink"}>
          {entry.definition}
        </Txt>
      </View>
      {ref}
    </View>
  );
}

function Flows() {
  const s = useStyles();
  return (
    <CardGrid maxColumns={2} minColumnWidth={360}>
      <FlowPanel title={t.lifecycle} intro={t.lifecycleIntro} steps={LOG_LIFECYCLE} testID="glossary-lifecycle" />
      <FlowPanel title={t.fileFlow} intro={t.fileFlowIntro} steps={FILE_FLOW} testID="glossary-file-flow" />
      <Panel title={t.workModes}>
        <View style={s.modes}>
          {WORK_MODES.map((mode) => (
            <View key={mode.title} style={s.mode}>
              <Txt bold tone="olive">
                {mode.title}
              </Txt>
              {mode.points.map((point) => (
                <Bullet key={point}>{point}</Bullet>
              ))}
            </View>
          ))}
        </View>
      </Panel>
      {MORE_FLOWS.map((flow) => (
        <FlowPanel key={flow.title} {...flow} />
      ))}
    </CardGrid>
  );
}

function FlowPanel({ title, intro, steps, testID }: { title: string; intro: string; steps: FlowStep[]; testID?: string }) {
  const s = useStyles();
  return (
    <Panel title={title} testID={testID}>
      <Txt variant="small" tone="muted" style={s.intro}>
        {intro}
      </Txt>
      <View>
        {steps.map((step, i) => (
          <View key={step.label} style={s.step}>
            <View style={s.rail}>
              <View style={s.dot}>
                <Txt variant="caption" bold tone="onOlive">
                  {String(i + 1)}
                </Txt>
              </View>
              {i < steps.length - 1 ? <View style={s.line} /> : null}
            </View>
            <View style={s.stepBody}>
              <View style={s.stepTop}>
                <Txt bold style={s.shrink}>
                  {step.label}
                </Txt>
                <Txt variant="caption" tone="gold">
                  {step.who}
                </Txt>
              </View>
              <Txt variant="small" tone="muted">
                {step.detail}
              </Txt>
            </View>
          </View>
        ))}
      </View>
    </Panel>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  soft: { color: th.c.onForestMuted },
  seal: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: th.c.goldBright, alignItems: "center", justifyContent: "center" },
  desk: { flexDirection: "row", alignItems: "flex-start", gap: th.space.lg },
  side: { width: 280, gap: th.space.md },
  main: { flex: 1, minWidth: 0, gap: th.space.lg },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 46,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
    backgroundColor: th.c.surface,
    paddingHorizontal: th.space.md,
  },
  input: { flex: 1, minWidth: 0, minHeight: 44, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
  nav: { padding: 0, gap: 0, overflow: "hidden", borderRadius: th.radius.md },
  navRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 42, paddingHorizontal: th.space.md },
  hover: { backgroundColor: th.c.surface2 },
  on: { backgroundColor: th.c.oliveSoft },
  chipsRow: { flexGrow: 0, marginHorizontal: -th.space.lg },
  chips: { gap: th.space.sm, paddingHorizontal: th.space.lg },
  row: { flexDirection: "row", alignItems: "baseline", gap: th.space.lg, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  stack: { gap: 2, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  ruled: { borderTopWidth: 1, borderTopColor: th.c.line },
  term: { width: 140 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  wordsPhone: { gap: 2 },
  ref: { width: 170, textAlign: "right" },
  modes: { flexDirection: "row", gap: th.space.lg, flexWrap: "wrap" },
  mode: { flex: 1, minWidth: 200, gap: 4 },
  intro: { marginBottom: th.space.sm },
  step: { flexDirection: "row", gap: th.space.md },
  rail: { alignItems: "center", width: 26 },
  dot: { width: 26, height: 26, borderRadius: 13, backgroundColor: th.c.olive, alignItems: "center", justifyContent: "center" },
  line: { flex: 1, width: 2, backgroundColor: th.c.line, marginVertical: 2 },
  stepBody: { flex: 1, minWidth: 0, paddingBottom: th.space.md, gap: 2 },
  stepTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: th.space.sm },
}));

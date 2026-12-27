import { LucideIcon, Search, SlidersHorizontal } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import { BandCell, BandCells, ChipStrip, FilterRegister, FilterStrip, Option, STRIP_HEIGHT } from "./filters";
import FilterPanel, { ActiveFilter, ActiveFilters, FilterSection } from "./FilterPanel";
import SectionHead from "./SectionHead";
import StickyBand, { CONTENT_TOP, PIN_TOP, pinnedFilters, THIN_SCROLL, useBandFold } from "./StickyBand";

interface Props<T, K extends string> {
  testID: string;
  /** Main figure of the forest band, its words and one line under them. */
  total: string;
  heading: string;
  note?: string;
  cells?: { title: string; items: BandCell<K>[]; selected: K | null; onSelect: (key: K) => void };
  /** Drawn on the band in place of `cells`. */
  band?: (folded: boolean) => React.ReactNode;
  /** Choices of the side column (on the phone: chips, the first ones in sight and the others behind « Filtrer » when there are more than two rows). */
  sides: FilterSection[];
  /** Desktop: the filters in one panel, those in use as tags beside the title. */
  active?: ActiveFilter[];
  /** Quick filter on one row above the table. */
  strip?: { title: string; options: Option[] };
  title: string;
  onClear?: () => void;
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  action?: React.ReactNode;
  /** Phone: the action goes under the list instead of above it. */
  actionLast?: boolean;
  /** Under the table. */
  footnote?: React.ReactNode;
  notice?: React.ReactNode;
  rows: T[];
  rowKey: (row: T) => string;
  rowTestID: (row: T) => string;
  onOpen: (row: T) => void;
  columns: TableColumn<T>[];
  /** Content of a row on the phone. */
  phoneRow: (row: T) => React.ReactNode;
  ready: boolean;
  loading: boolean;
  error: boolean;
  onReload: () => void;
  empty: string;
  /** Dialogs of the page. */
  children?: React.ReactNode;
}

/** Page of a Ministry register: forest band, filters on the side, table; cards on the phone. */
export default function RegisterPage<T, K extends string>(p: Props<T, K>) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [more, setMore] = useState(false);
  const moved = useRef(false);
  moved.current = desktop && folded;
  const chosen = p.active ? p.active.map((f) => f.label).join("|") : p.title;
  useEffect(() => {
    if (moved.current) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  }, [chosen]);
  const hidden = p.sides.length > 2 || (p.strip && p.sides.length > 1) ? p.sides.slice(1) : [];
  const inUse = hidden.reduce((n, side) => n + (side.options.some((o) => o.on && o.key !== "all") ? 1 : 0), 0);
  const shownSides = hidden.length && !more ? p.sides.slice(0, 1) : p.sides;

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID={`${p.testID}-total`}
      >
        {p.ready ? p.total : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {p.heading}
        </Txt>
        {!folded && p.note ? (
          <Txt variant="small" style={s.soft}>
            {p.note}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const cells = p.band ? (
    p.band(folded)
  ) : p.cells ? (
    <BandCells title={p.cells.title} folded={folded} ready={p.ready} selected={p.cells.selected} onSelect={p.cells.onSelect} cells={p.cells.items} />
  ) : null;
  const search = p.search ? (
    <View style={[s.search, desktop && s.flex]}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID={`${p.testID}-search`}
        style={s.searchInput}
        value={p.search.value}
        onChangeText={p.search.onChange}
        placeholder={p.search.placeholder}
        accessibilityLabel={p.search.placeholder}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
      />
    </View>
  ) : null;
  const status =
    p.loading && !p.ready ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : p.error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: p.onReload }} />
    ) : p.rows.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID={`${p.testID}-empty`}>
          {p.empty}
        </Txt>
      </Card>
    ) : null;
  const refresh = <RefreshControl refreshing={p.loading && p.ready} onRefresh={p.onReload} />;

  if (desktop) {
    return (
      <View style={s.screen} testID={p.testID}>
        <ScrollView
          ref={page}
          style={[s.flex, THIN_SCROLL]}
          contentContainerStyle={s.page}
          refreshControl={refresh}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
        >
          <StickyBand folded={folded}>
            {summary}
            {cells}
          </StickyBand>
          <View style={s.body}>
            {p.sides.length ? (
              <View style={[s.side, pinnedFilters(width >= 1240 ? 272 : 232)]} testID={`${p.testID}-side`}>
                {p.active ? (
                  <FilterPanel sections={p.sides} />
                ) : (
                  p.sides.map((side) => <FilterRegister key={side.title} title={side.title} options={side.options} />)
                )}
              </View>
            ) : null}
            <View style={s.main}>
              <SectionHead
                title={p.title}
                action={p.onClear ? (p.active ? fr.ministry.panel.clear : fr.ministry.inbox.clear) : undefined}
                onAction={p.onClear}
                testID={`${p.testID}-clear`}
              >
                {p.active?.length ? <ActiveFilters filters={p.active} /> : null}
              </SectionHead>
              {search || p.action ? (
                <View style={s.tools}>
                  {search}
                  {p.action}
                </View>
              ) : null}
              {p.strip ? <FilterStrip title={p.strip.title} options={p.strip.options} stuck={folded} testID={`${p.testID}-strip`} /> : null}
              {p.notice}
              {status}
              {p.rows.length && !p.error ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP + (p.strip ? STRIP_HEIGHT : 0), stuck: folded }}
                  testID={`${p.testID}-table`}
                  rows={p.rows}
                  rowKey={p.rowKey}
                  rowTestID={p.rowTestID}
                  onRowPress={p.onOpen}
                  columns={p.columns}
                />
              ) : null}
              {p.footnote}
            </View>
          </View>
        </ScrollView>
        {p.children}
      </View>
    );
  }

  return (
    <View style={s.screen} testID={p.testID}>
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {cells}
        </View>
        {p.actionLast ? null : p.action}
        {hidden.length ? (
          <View style={s.tools}>
            <View style={s.flex}>{search}</View>
            <Pressable
              testID={`${p.testID}-filters`}
              onPress={() => setMore(!more)}
              accessibilityRole="button"
              accessibilityLabel={inUse ? `${fr.ministry.filter} (${inUse})` : fr.ministry.filter}
              accessibilityState={{ expanded: more }}
              style={[s.filter, (more || inUse > 0) && s.filterOn]}
            >
              <SlidersHorizontal size={18} color={more || inUse ? theme.c.onForest : theme.c.olive} strokeWidth={1.8} />
              {inUse ? (
                <Txt variant="small" numeric tone="onForest">
                  {String(inUse)}
                </Txt>
              ) : null}
            </Pressable>
          </View>
        ) : (
          search
        )}
        {shownSides.map((side) => (
          <ChipStrip key={side.title} options={side.options} />
        ))}
        {p.strip ? <ChipStrip options={p.strip.options} /> : null}
        {p.notice}
        {status}
        {p.rows.length && !p.error ? (
          <Card style={s.register}>
            {p.rows.map((row, i) => (
              <Pressable
                key={p.rowKey(row)}
                testID={p.rowTestID(row)}
                onPress={() => p.onOpen(row)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                {p.phoneRow(row)}
              </Pressable>
            ))}
          </Card>
        ) : null}
        {p.footnote}
        {p.actionLast ? p.action : null}
      </ScrollView>
      {p.children}
    </View>
  );
}

/** First cell of a row: a seal, the name of the record and what it is about. */
export function NameCell({ Icon, title, detail, tone = "forest" }: { Icon: LucideIcon; title: string; detail?: string | null; tone?: "forest" | "risk" }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <View style={s.nameCell}>
      <View style={[s.seal, tone === "risk" && s.sealRisk]}>
        <Icon size={19} color={tone === "risk" ? theme.c.risk : theme.c.goldBright} strokeWidth={1.6} />
      </View>
      <View style={s.flex}>
        <Txt variant="small" bold numberOfLines={2}>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="caption" tone="muted" numberOfLines={2}>
            {detail}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** Two lines of a cell: the fact, then its context. */
export function TextCell({ text, note, tone = "ink", numeric, right }: { right?: boolean; text: string | null | undefined; note?: string | null; tone?: "ink" | "risk" | "warn" | "muted"; numeric?: boolean }) {
  return (
    <>
      <Txt variant="small" numeric={numeric} tone={text ? tone : "muted"} numberOfLines={2} style={right && { textAlign: "right" }}>
        {text ?? "—"}
      </Txt>
      {note ? (
        <Txt variant="caption" tone="muted" numberOfLines={2} style={right && { textAlign: "right" }}>
          {note}
        </Txt>
      ) : null}
    </>
  );
}

/** A state: its colour and its word. */
export function StateDot({ color, label }: { color: string; label: string }) {
  const s = useStyles();
  return (
    <View style={s.line}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Txt variant="small">{label}</Txt>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  page: { paddingBottom: 56 },
  flex: { flex: 1, minWidth: 0 },
  white: { color: th.c.onForest },
  soft: { color: th.c.onForestMuted },
  bandCard: { backgroundColor: th.c.forestDeep, borderRadius: th.radius.md, padding: th.space.lg, gap: th.space.lg },
  count: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  figure: { fontSize: 44, lineHeight: 50 },
  figureDesktop: { fontSize: 64, lineHeight: 70 },
  figureFolded: { fontSize: 32, lineHeight: 38 },
  body: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: th.space.xl,
    paddingHorizontal: th.space.xl,
    paddingTop: th.space.xl,
  },
  side: { gap: th.space.lg },
  main: { flex: 1, minWidth: 0, gap: th.space.md },
  tools: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 44,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    paddingHorizontal: th.space.md,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 42, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
  filter: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: th.space.sm,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  filterOn: { backgroundColor: th.c.forest, borderColor: th.c.forest },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  register: { padding: 0, gap: 0, borderRadius: th.radius.md, overflow: "hidden" },
  row: { padding: th.space.md, gap: th.space.sm },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  pressed: { opacity: 0.7 },
  nameCell: { flexDirection: "row", alignItems: "center", gap: th.space.md, alignSelf: "stretch" },
  seal: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: th.c.forest,
    borderWidth: 1.5,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  sealRisk: { backgroundColor: th.c.riskSoft, borderColor: th.c.risk },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
}));

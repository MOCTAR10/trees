import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { motion } from "../../web/DesktopFrame";
import { Option } from "./filters";
import { FILTER_SCROLL_CSS, pinnedFilters } from "./StickyBand";

const t = fr.ministry.panel;
/** Choices in sight before the search and « Voir les autres »; a list just above it is shown whole. */
const SHOWN = 8;
const WHOLE = 10;

export interface FilterSection {
  title: string;
  options: Option[];
  /** Points to look at: a dot instead of a share. */
  watch?: boolean;
}
export interface ActiveFilter {
  key: string;
  label: string;
  onRemove: () => void;
}

/** Tags of the filters in use: those without a label are not. */
export type ActiveChoice = [key: string, label: string | false | null | undefined, onRemove: () => void];
export const activeFilters = (...list: ActiveChoice[]): ActiveFilter[] =>
  list.flatMap(([key, label, onRemove]) => (label ? [{ key, label, onRemove }] : []));

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const inUse = (options: Option[]): Option | undefined => options.find((o) => o.on && o.key !== "all");

function Row({ option, total, watch, nested }: { option: Option; total: number; watch?: boolean; nested?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const { on, count, label } = option;
  const quiet = !count && !on;
  const filtering = on && option.key !== "all";
  return (
    <Pressable
      testID={option.testID}
      onPress={option.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} (${count})`}
      accessibilityState={{ selected: on }}
      style={(state) => [s.row, nested && s.rowNested, motion("background-color", 160), (state as { hovered?: boolean }).hovered && s.hover, filtering && s.on]}
    >
      {filtering ? <View style={s.edge} /> : null}
      {watch ? <View style={[s.dot, { backgroundColor: !count ? theme.c.line : option.live ? theme.c.ok : option.alert ? theme.c.gold : theme.c.olive }]} /> : null}
      <View style={s.words}>
        <View style={s.line}>
          <Txt variant="small" bold={on} tone={quiet ? "muted" : "ink"} style={s.flex}>
            {label}
          </Txt>
          <Txt variant="small" numeric tone={quiet ? "muted" : "ink"}>
            {count.toLocaleString("fr-FR")}
          </Txt>
        </View>
        {watch || option.key === "all" ? null : (
          <View style={s.track}>
            <View style={[s.share, motion("width", 260), { width: `${total ? Math.min(100, (count / total) * 100) : 0}%` }]} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

function Choices({ options, watch, nested }: { options: Option[]; watch?: boolean; nested?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const whole = options.find((o) => o.key === "all");
  const list = options.filter((o) => o.key !== "all");
  const long = list.length > WHOLE;
  const q = plain(query.trim());
  const found = q ? list.filter((o) => plain(o.label).includes(q)) : list;
  const first = new Set([...list].sort((a, b) => Number(b.count > 0) - Number(a.count > 0)).slice(0, SHOWN));
  const shown = q || all || !long ? found : found.filter((o) => first.has(o) || o.on);
  const total = whole?.count ?? Math.max(0, ...list.map((o) => o.count));
  const left = found.length - shown.length;
  return (
    <>
      {long && !nested ? (
        <View style={s.search}>
          <Search size={15} color={theme.c.muted} strokeWidth={1.8} />
          <TextInput
            testID={`${whole?.testID ?? "choices"}-search`}
            style={s.input}
            value={query}
            onChangeText={setQuery}
            placeholder={t.search}
            accessibilityLabel={t.search}
            placeholderTextColor={theme.c.muted}
          />
        </View>
      ) : null}
      {whole && !q ? <Row option={whole} total={total} /> : null}
      {shown.map((o) => (
        <React.Fragment key={o.key}>
          <Row option={o} total={total} watch={watch} nested={nested} />
          {o.children?.length ? (
            <View style={s.nest}>
              <Choices options={o.children} nested />
            </View>
          ) : null}
        </React.Fragment>
      ))}
      {q && !found.length ? (
        <Txt variant="caption" tone="muted" style={s.none}>
          {t.none}
        </Txt>
      ) : null}
      {left > 0 || (all && long && !q) ? (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button" style={s.more}>
          <Txt variant="caption" tone="olive" bold>
            {all ? t.less : t.more(left)}
          </Txt>
        </Pressable>
      ) : null}
    </>
  );
}

function useHairlineBar(): void {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined" || document.getElementById("fn-filter-scroll")) return;
    const style = document.createElement("style");
    style.id = "fn-filter-scroll";
    style.textContent = FILTER_SCROLL_CSS;
    document.head.appendChild(style);
  }, []);
}

/** Desktop filters in one pinned card: sections that fold, a gold edge on the choice in use, what depends on it right under it. */
export default function FilterPanel({ sections }: { sections: FilterSection[] }) {
  const theme = useTheme();
  const s = useStyles();
  useHairlineBar();
  const width = useWindowDimensions().width >= 1240 ? 272 : 224;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <Card style={[s.panel, pinnedFilters(width)]}>
      <View style={s.head}>
        <SlidersHorizontal size={16} color={theme.c.gold} strokeWidth={1.9} />
        <Txt variant="heading" accessibilityRole="header">
          {t.title}
        </Txt>
      </View>
      <View style={s.scroll} {...({ dataSet: { filterscroll: "1" } } as object)}>
        {sections.map(({ title, options, watch }) => {
          const folded = !!closed[title];
          const used = inUse(options);
          return (
            <View key={title} style={s.section}>
              <Pressable
                onPress={() => setClosed({ ...closed, [title]: !folded })}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ expanded: !folded }}
                style={s.sectionHead}
              >
                <Txt variant="small" bold tone="muted">
                  {title}
                </Txt>
                <Txt variant="caption" tone="olive" bold numberOfLines={1} style={s.used}>
                  {folded ? used?.label : null}
                </Txt>
                <View style={[motion("transform", 180), { transform: [{ rotate: folded ? "-90deg" : "0deg" }] }]}>
                  <ChevronDown size={16} color={theme.c.muted} />
                </View>
              </Pressable>
              {folded ? null : <Choices options={options} watch={watch} />}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** The filters in use, each one taken away by a click. */
export function ActiveFilters({ filters }: { filters: ActiveFilter[] }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tags} contentContainerStyle={s.tagRow}>
      {filters.map((f) => (
        <Pressable
          key={f.key}
          testID={`active-${f.key}`}
          onPress={f.onRemove}
          accessibilityRole="button"
          accessibilityLabel={t.remove(f.label)}
          style={(state) => [s.tag, (state as { hovered?: boolean }).hovered && s.hover]}
        >
          <Txt variant="small" bold numberOfLines={1}>
            {f.label}
          </Txt>
          <X size={14} color={theme.c.muted} strokeWidth={2} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  panel: {
    padding: 0,
    gap: 0,
    borderRadius: th.radius.md,
    overflow: "hidden",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.3 : 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
  },
  scroll: { flexShrink: 1, minHeight: 0 },
  head: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: th.space.sm + 2, minHeight: 48, paddingHorizontal: th.space.lg },
  section: { borderTopWidth: 1, borderTopColor: th.c.line, paddingBottom: th.space.sm },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 40, paddingHorizontal: th.space.lg },
  used: { flex: 1, minWidth: 0, textAlign: "right" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm + 2, minHeight: 38, paddingVertical: 6, paddingHorizontal: th.space.lg },
  rowNested: { minHeight: 34, paddingVertical: 4, paddingLeft: th.space.md },
  hover: { backgroundColor: th.c.surface2 },
  on: { backgroundColor: th.c.oliveSoft },
  edge: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3, backgroundColor: th.c.gold },
  dot: { width: 8, height: 8, borderRadius: 4 },
  words: { flex: 1, minWidth: 0, gap: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  track: { height: 2, borderRadius: 1, backgroundColor: th.c.line },
  share: { height: 2, borderRadius: 1, backgroundColor: th.c.olive },
  nest: { marginLeft: th.space.lg + 4, borderLeftWidth: 1, borderLeftColor: th.c.line },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    marginHorizontal: th.space.lg,
    marginBottom: 6,
    paddingHorizontal: th.space.sm,
    borderRadius: th.radius.sm + 2,
    backgroundColor: th.c.surface2,
  },
  input: { flex: 1, minWidth: 0, height: 32, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 13.5 },
  none: { paddingHorizontal: th.space.lg, paddingVertical: th.space.sm },
  more: { minHeight: 32, justifyContent: "center", paddingHorizontal: th.space.lg },
  tags: { flexGrow: 0, flexShrink: 1 },
  tagRow: { gap: th.space.sm, alignItems: "center" },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingLeft: th.space.md,
    paddingRight: th.space.sm,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
}));

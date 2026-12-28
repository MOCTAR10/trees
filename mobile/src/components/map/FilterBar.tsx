import { Info, SlidersHorizontal, X } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";

import { useDesktop } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const t = fr.map.bar;
type Hover = { pressed: boolean; hovered?: boolean };

export interface Chip {
  key: string;
  testID: string;
  color: string;
  label: string;
  n?: number;
}

/** The system a set of figures is meant to come from. */
export function SourceTag({ name }: { name: string }) {
  const s = useStyles();
  return (
    <View style={s.source}>
      <View style={s.sourceMark} />
      <Txt variant="caption" bold style={s.sourceText}>
        {name}
      </Txt>
    </View>
  );
}

/** The legend of the marks, which is also their filter: a press keeps one kind, a second press gives them all back. */
export default function FilterBar({
  figure,
  unit,
  before,
  source,
  chips,
  chosen,
  onToggle,
  more,
}: {
  figure: string;
  unit: string;
  before?: React.ReactNode;
  /** System the kinds are meant to come from, said in full under the pointer. */
  source?: { name: string; of: string; note: string };
  chips: Chip[];
  chosen: string[];
  onToggle: (key: string) => void;
  more?: { count: number; open: boolean; press: () => void };
}) {
  const s = useStyles();
  const desktop = useDesktop();
  const [told, setTold] = React.useState(false);
  const total = (
    <View style={[s.total, desktop && s.totalDesktop]}>
      <Txt variant="heading" numeric tone="onForest" testID="map-total">
        {figure}
      </Txt>
      <Txt variant="caption" style={s.soft}>
        {unit}
      </Txt>
    </View>
  );
  return (
    <View style={[s.bar, desktop ? s.barDesktop : s.barPhone]} testID="map-filters">
      {more ? (
        <Pressable
          testID="filter-button"
          onPress={more.press}
          accessibilityRole="button"
          accessibilityLabel={more.count ? t.filterCount(more.count) : t.filter}
          accessibilityState={{ expanded: more.open }}
          style={({ hovered }: Hover) => [s.more, hovered && s.over, (more.open || more.count > 0) && s.moreOn]}
        >
          <SlidersHorizontal size={17} color={more.open || more.count ? "#12301C" : "#E3C66A"} />
          <Txt variant="small" bold style={more.open || more.count ? s.dark : s.gold}>
            {more.count ? t.filterCount(more.count) : t.filter}
          </Txt>
        </Pressable>
      ) : null}
      {desktop ? total : null}
      {before}
      <View style={s.kinds}>
        {source ? (
          <Pressable
            testID="filter-source"
            onPress={() => setTold((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={`${source.of}, ${source.name}. ${source.note}`}
            accessibilityState={{ expanded: told }}
            hitSlop={{ top: 8, bottom: 0, left: 0, right: 0 }}
            style={s.heading}
          >
            <SourceTag name={source.name} />
            <Txt variant="caption" style={s.soft}>
              {source.of}
            </Txt>
            <View style={s.rule} />
            <Info size={14} color={told ? "#E3C66A" : "#A9BC98"} />
          </Pressable>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.line}>
          {chips.map((c) => {
            const on = chosen.includes(c.key);
            const off = chosen.length > 0 && !on;
            return (
              <Pressable
                key={c.key}
                testID={c.testID}
                onPress={() => onToggle(c.key)}
                accessibilityRole="button"
                accessibilityLabel={c.n == null ? c.label : `${c.label} (${c.n})`}
                accessibilityState={{ selected: on }}
                style={({ hovered }: Hover) => [s.chip, !desktop && s.chipPhone, hovered && s.over, on && s.chipOn, (off || c.n === 0) && !on && s.faded]}
              >
                <View style={[s.dot, { backgroundColor: c.color }]} />
                <Txt variant="small" tone="onForest" bold={on} numberOfLines={1}>
                  {c.label}
                </Txt>
                {c.n != null ? (
                  <Txt variant="small" bold numeric style={on ? s.gold : s.soft}>
                    {c.n}
                  </Txt>
                ) : null}
              </Pressable>
            );
          })}
          {desktop ? null : total}
        </ScrollView>
      </View>
      {source && told ? (
        <Pressable testID="filter-source-note" onPress={() => setTold(false)} accessibilityRole="button" style={[s.note, !desktop && s.notePhone]}>
          <Txt variant="small" tone="onForest">
            {source.note}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Filters in use, each one dropped by a press; then what to do when nothing is left in sight. */
export function FilterTags({
  tags,
  onClear,
  hint,
  shifted,
}: {
  tags: { key: string; label: string; drop: () => void }[];
  onClear?: () => void;
  hint?: { text: string; label: string; press: () => void } | null;
  shifted: boolean;
}) {
  const s = useStyles();
  const desktop = useDesktop();
  if (!tags.length && !hint && !onClear) return null;
  return (
    <View style={[s.tags, desktop ? s.tagsDesktop : s.tagsPhone, desktop && shifted && s.tagsBeside]} pointerEvents="box-none">
      {hint ? (
        <View style={s.hint} testID="map-nothing">
          <Txt variant="small" tone="onForest">
            {hint.text}
          </Txt>
          <Pressable testID="map-nothing-action" onPress={hint.press} accessibilityRole="button" style={s.hintAction}>
            <Txt variant="small" bold style={s.gold}>
              {hint.label}
            </Txt>
          </Pressable>
        </View>
      ) : null}
      {tags.map((tag) => (
        <Pressable
          key={tag.key}
          testID={`tag-${tag.key}`}
          onPress={tag.drop}
          accessibilityRole="button"
          accessibilityLabel={t.drop(tag.label)}
          style={({ hovered }: Hover) => [s.tag, hovered && s.tagOver]}
        >
          <Txt variant="small" bold style={s.dark} numberOfLines={1}>
            {tag.label}
          </Txt>
          <X size={15} color="#12301C" />
        </Pressable>
      ))}
      {onClear ? (
        <Pressable testID="filters-reset" onPress={onClear} accessibilityRole="button" style={({ hovered }: Hover) => [s.clear, hovered && s.over]}>
          <Txt variant="small" bold tone="onForest">
            {t.clear}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const GLASS = { backgroundColor: "rgba(12,34,21,0.94)", borderWidth: 1, borderColor: "rgba(227,198,106,0.38)" };

const useStyles = makeStyles((th) => ({
  bar: { ...GLASS, position: "absolute", flexDirection: "row", alignItems: "center", gap: 6, padding: 5, borderRadius: 14 },
  barDesktop: { left: 16, bottom: 34, maxWidth: "90%" },
  barPhone: { left: 12, right: 12, bottom: 32 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: 4 },
  total: { flexDirection: "row", alignItems: "baseline", gap: 6, paddingHorizontal: 10 },
  /* Wide enough for « 34 sur 60 arbres »: the choices never slide under the pointer. */
  totalDesktop: { minWidth: 132, marginRight: 4, borderRightWidth: 1, borderRightColor: "rgba(255,255,255,0.18)" },
  soft: { color: th.c.onForestMuted },
  gold: { color: "#E3C66A" },
  dark: { color: "#12301C" },
  kinds: { flexShrink: 1, minWidth: 0 },
  heading: { flexDirection: "row", alignItems: "center", gap: 8, height: 20, marginTop: 1, paddingHorizontal: 9 },
  rule: { flex: 1, height: 1, backgroundColor: "rgba(227,198,106,0.35)" },
  note: { ...GLASS, position: "absolute", right: 0, bottom: "100%", marginBottom: 8, maxWidth: 380, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, zIndex: 5 },
  notePhone: { left: 0, maxWidth: undefined },
  source: { flexDirection: "row", alignItems: "center", gap: 6, height: 18, paddingHorizontal: 8, borderRadius: 5, backgroundColor: "#E3C66A" },
  sourceMark: { width: 6, height: 6, borderRadius: 1, backgroundColor: "#12301C", transform: [{ rotate: "45deg" }] },
  sourceText: { color: "#12301C", letterSpacing: 1.2, lineHeight: 16 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: "transparent" },
  chipPhone: { height: 44 },
  chipOn: { backgroundColor: "rgba(227,198,106,0.2)", borderColor: "#E3C66A" },
  faded: { opacity: 0.55 },
  over: { backgroundColor: "rgba(255,255,255,0.12)" },
  dot: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.5, borderColor: "#FFFFFF" },
  more: { alignSelf: "stretch", minWidth: 112, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: 7, minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: "rgba(227,198,106,0.5)" },
  moreOn: { backgroundColor: "#E3C66A", borderColor: "#E3C66A" },
  tags: { position: "absolute", flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  tagsDesktop: { left: 16, right: 72, bottom: 112 },
  tagsBeside: { left: 380 },
  tagsPhone: { left: 12, right: 68, bottom: 120 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34, maxWidth: 260, paddingHorizontal: 12, borderRadius: 17, backgroundColor: "#E3C66A" },
  tagOver: { backgroundColor: "#F0D98C" },
  clear: { ...GLASS, minHeight: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 17 },
  hint: { ...GLASS, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, paddingHorizontal: 12, borderRadius: 17 },
  hintAction: { minHeight: 34, justifyContent: "center" },
}));

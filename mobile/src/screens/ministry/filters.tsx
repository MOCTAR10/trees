import React from "react";
import { Pressable, ScrollView, View } from "react-native";

import { useDesktop } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { PIN_TOP, pinnedAt, THIN_SCROLL } from "./StickyBand";

export interface Option {
  key: string;
  testID: string;
  label: string;
  count: number;
  on: boolean;
  onPress: () => void;
  /** Asks for action when it counts something. */
  alert?: boolean;
  /** Follows what is happening now. */
  live?: boolean;
  /** Choices that depend on this one, shown under it. */
  children?: Option[];
}

function Chip({ option }: { option: Option }) {
  const s = useStyles();
  const { on, label, count, testID, onPress } = option;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[s.chip, on && s.chipOn]}
      hitSlop={4}
    >
      <Txt variant="small" bold={on} tone={on ? "onForest" : "ink"}>
        {label}
      </Txt>
      <Txt variant="small" numeric style={on ? s.gold : s.mutedText}>
        {String(count)}
      </Txt>
    </Pressable>
  );
}

/** Phone filter: one line of choices swiped sideways. */
export function ChipStrip({ options }: { options: Option[] }) {
  const s = useStyles();
  return (
    <View style={s.chipStrip}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {options.map((o) => (
          <Chip key={o.key} option={o} />
        ))}
      </ScrollView>
    </View>
  );
}

export const STRIP_HEIGHT = 56;

/** Desktop filter on one row: the choices side by side, the number of entries above each name. */
export function FilterStrip({ title, options, stuck, testID }: { title: string; options: Option[]; stuck: boolean; testID?: string }) {
  const s = useStyles();
  return (
    <View style={[s.strip, stuck && s.stripStuck, pinnedAt(PIN_TOP)]} accessibilityLabel={title} testID={testID}>
      <ScrollView horizontal style={THIN_SCROLL} contentContainerStyle={s.stripRow}>
        {options.map(({ key, testID: id, label, count, on, onPress }, i) => {
          const idle = count === 0 && !on;
          return (
            <Pressable
              key={key}
              testID={id}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={`${label} (${count})`}
              accessibilityState={{ selected: on }}
              style={(state) => [
                s.stripCell,
                i > 0 && s.stripRule,
                (state as { hovered?: boolean }).hovered && s.optionHover,
                on && s.stripOn,
              ]}
            >
              <Txt variant="body" numeric tone={idle ? "muted" : "ink"} style={s.stripCount}>
                {String(count)}
              </Txt>
              <Txt variant="caption" bold={on} tone={idle ? "muted" : "ink"} numberOfLines={1}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Adds a choice to those in use, or takes it back. */
export const toggle = (list: string[], key: string): string[] => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

export interface BandCell<K extends string> {
  key: K;
  testID: string;
  label: string;
  count: number;
  color: string;
}

/** Counts on the forest band: their share as a scale, then one button each, which filters the page. */
export function BandCells<K extends string>({
  title,
  cells,
  selected,
  onSelect,
  folded,
  ready,
}: {
  title: string;
  cells: BandCell<K>[];
  selected: K | null;
  onSelect: (key: K) => void;
  folded: boolean;
  ready: boolean;
}) {
  const s = useStyles();
  const desktop = useDesktop();
  const rows = !desktop && cells.length > 4;
  const tight = !desktop && cells.length > 3 && !rows;
  return (
    <View style={desktop ? s.cellsDesktop : null} accessibilityLabel={title}>
      <View style={[s.scale, folded && s.hidden]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {cells.map(({ key, count, color }) =>
          count > 0 ? <View key={key} style={{ flex: count, backgroundColor: color, opacity: selected && selected !== key ? 0.3 : 1 }} /> : null,
        )}
      </View>
      <View style={[s.cells, folded && s.cellsFolded, rows && s.cellsRows]}>
        {cells.map(({ key, testID, label, count, color }, i) => (
          <Pressable
            key={key}
            testID={testID}
            onPress={() => onSelect(key)}
            accessibilityRole="button"
            accessibilityLabel={`${label} (${count})`}
            accessibilityState={{ selected: selected === key }}
            style={(state) => [
              s.cell,
              desktop && s.cellDesktop,
              desktop && cells.length > 4 && s.cellMany,
              tight && s.cellTight,
              rows && s.cellRow,
              folded && s.cellFolded,
              i > 0 && s.cellRule,
              (state as { hovered?: boolean }).hovered && s.cellHover,
              selected === key && s.cellOn,
            ]}
          >
            <View style={s.cellLabel}>
              <Txt variant={folded ? "heading" : "title"} numeric tone="onForest">
                {ready ? String(count) : "–"}
              </Txt>
              {tight ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
            </View>
            <View style={[s.cellLabel, folded && s.flex]}>
              {tight ? null : <View style={[s.dot, { backgroundColor: color }]} />}
              <Txt variant="caption" style={[s.soft, s.flex]}>
                {label}
              </Txt>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const ON_BAND_LINE = "rgba(255,255,255,0.18)";

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  soft: { color: th.c.onForestMuted },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cellLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  chipStrip: { marginHorizontal: -th.space.lg, marginVertical: -th.space.xs, paddingVertical: th.space.xs, backgroundColor: th.c.bg },
  chips: { gap: th.space.sm, paddingHorizontal: th.space.lg },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  chipOn: { backgroundColor: th.c.forest, borderColor: th.c.forest },
  optionHover: { backgroundColor: th.c.surface2 },
  strip: {
    height: STRIP_HEIGHT,
    zIndex: 3,
    overflow: "hidden",
    backgroundColor: th.c.surface,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
  },
  stripStuck: { borderRadius: 0, borderTopWidth: 0 },
  stripRow: { flexGrow: 1 },
  stripCell: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: th.space.sm,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  stripRule: { borderLeftWidth: 1, borderLeftColor: th.c.line },
  stripOn: { backgroundColor: th.c.oliveSoft, borderBottomColor: th.c.gold },
  stripCount: { lineHeight: 20 },
  gold: { color: th.c.goldBright },
  mutedText: { color: th.c.muted },
  cellsDesktop: { width: 540, flexShrink: 1 },
  scale: { flexDirection: "row", gap: 2, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: ON_BAND_LINE },
  cells: {
    flexDirection: "row",
    marginTop: th.space.md,
    borderWidth: 1,
    borderColor: ON_BAND_LINE,
    borderRadius: th.radius.md,
    overflow: "hidden",
  },
  cellsFolded: { marginTop: 0 },
  cell: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    padding: th.space.sm + 2,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  cellDesktop: { paddingHorizontal: th.space.lg },
  cellTight: { paddingHorizontal: 6 },
  cellsRows: { flexWrap: "wrap" },
  cellRow: { flexGrow: 1, flexShrink: 0, flexBasis: "32%" },
  cellMany: { paddingHorizontal: th.space.sm + 2 },
  cellFolded: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: 4, paddingHorizontal: th.space.md },
  cellRule: { borderLeftWidth: 1, borderLeftColor: ON_BAND_LINE },
  cellHover: { backgroundColor: "rgba(255,255,255,0.06)" },
  cellOn: { backgroundColor: "rgba(255,255,255,0.12)", borderBottomColor: th.c.goldBright },
  hidden: { display: "none" },
}));

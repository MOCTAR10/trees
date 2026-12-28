import { ArrowLeft, ArrowRight, FileText, RotateCw, Satellite, TreePine, X } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { TimberPosition } from "../../api/client";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { byNumber, STAGE_COLORS, stageCounts, STAGES } from "../../utils/places";
import { treeLabel } from "../../utils/trees";
import { THIN_SCROLL } from "../../screens/ministry/StickyBand";
import StageBar from "./StageBar";

const t = fr.map.place;
type Hover = { pressed: boolean; hovered?: boolean };
type Icon = typeof X;

/** The card of a place, laid over the map: title, facts, actions, then its own list. */
export function PlaceCard({
  testID,
  color,
  kind,
  title,
  onClose,
  closeID,
  children,
}: {
  testID: string;
  color: string;
  kind: string;
  title: string;
  onClose: () => void;
  closeID: string;
  children?: React.ReactNode;
}) {
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.card, desktop && s.cardDesktop]} testID={testID}>
      <View style={s.head}>
        <View style={[s.mark, { backgroundColor: color }]} />
        <View style={s.flex}>
          <Txt variant="caption" style={s.soft}>
            {kind}
          </Txt>
          <Txt variant="heading" tone="onForest" numberOfLines={2} accessibilityRole="header">
            {title}
          </Txt>
        </View>
        <Pressable testID={closeID} onPress={onClose} accessibilityRole="button" accessibilityLabel={fr.map.close} style={s.close}>
          <X size={20} color="#FFFFFF" />
        </Pressable>
      </View>
      <ScrollView style={[s.scroll, THIN_SCROLL]} contentContainerStyle={s.body}>
        {children}
      </ScrollView>
    </View>
  );
}

export function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  const s = useStyles();
  return (
    <View>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={s.fact}>
            <Txt variant="small" tone="muted">
              {label}
            </Txt>
            <Txt variant="small" bold style={s.value} numberOfLines={2}>
              {value}
            </Txt>
          </View>
        ))}
    </View>
  );
}

export function Actions({ items }: { items: ({ id: string; label: string; Icon: Icon; press: () => void; on?: boolean; main?: boolean } | null)[] }) {
  const th = useTheme();
  const s = useStyles();
  return (
    <View style={s.actions}>
      {items.map((a) =>
        a ? (
          <Pressable
            key={a.id}
            testID={a.id}
            onPress={a.press}
            accessibilityRole="button"
            accessibilityState={{ selected: Boolean(a.on) }}
            style={({ hovered }: Hover) => [s.act, hovered && s.over, (a.main || a.on) && s.actMain]}
          >
            <a.Icon size={16} color={a.main || a.on ? th.c.onOlive : th.c.olive} />
            <Txt variant="small" bold tone={a.main || a.on ? "onOlive" : "olive"}>
              {a.label}
            </Txt>
          </Pressable>
        ) : null,
      )}
    </View>
  );
}

/** What stands in a place, stage by stage. */
export function StageSummary({ trees }: { trees: TimberPosition[] }) {
  const s = useStyles();
  if (!trees.length) {
    return (
      <Txt variant="small" tone="muted">
        {t.noTree}
      </Txt>
    );
  }
  const counts = stageCounts(trees);
  return (
    <View style={s.stages}>
      <StageBar parts={counts} height={10} />
      <View style={s.legend}>
        {counts
          .filter((c) => c.n)
          .map((c) => (
            <View key={c.stage} style={s.stage}>
              <View style={[s.dot, { backgroundColor: c.color }]} />
              <Txt variant="caption">{`${fr.timber.stages[c.stage]} ${c.n}`}</Txt>
            </View>
          ))}
      </View>
    </View>
  );
}

export function TreeList({ trees, onPick }: { trees: TimberPosition[]; onPick: (tree: TimberPosition) => void }) {
  const s = useStyles();
  const [all, setAll] = React.useState(false);
  const sorted = React.useMemo(() => [...trees].sort(byNumber), [trees]);
  if (!trees.length) return null;
  return (
    <View>
      <Txt variant="heading" accessibilityRole="header">
        {t.trees(trees.length)}
      </Txt>
      {(all ? sorted : sorted.slice(0, 30)).map((tr) => (
        <Pressable
          key={tr.tree_code}
          testID={`place-tree-${tr.tree_code}`}
          onPress={() => onPick(tr)}
          accessibilityRole="button"
          style={({ hovered }: Hover) => [s.item, hovered && s.over]}
        >
          <View style={[s.number, { backgroundColor: STAGE_COLORS[tr.status] }]}>
            <Txt variant="caption" bold style={s.white}>
              {tr.painted_number ?? "–"}
            </Txt>
          </View>
          <View style={s.flex}>
            <Txt variant="small" bold numberOfLines={1}>
              {tr.species_common ?? tr.species_scientific_name ?? fr.map.unknownSpecies}
            </Txt>
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {[fr.timber.stageOne[tr.status], tr.measured_dbh_cm != null ? t.dbh(tr.measured_dbh_cm) : null, tr.kept ? t.kept : null].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <ArrowRight size={16} color="#8B9678" />
        </Pressable>
      ))}
      {!all && sorted.length > 30 ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={s.item}>
          <Txt variant="small" bold tone="olive">
            {t.allTrees(sorted.length)}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export function AacList({ items, onPick }: { items: { id: number; name: string; holder?: string | null; trees: number }[]; onPick: (id: number) => void }) {
  const s = useStyles();
  if (!items.length) return null;
  return (
    <View>
      <Txt variant="heading" accessibilityRole="header">
        {t.blocks(items.length)}
      </Txt>
      {items.map((a) => (
        <Pressable key={a.id} testID={`place-aac-${a.id}`} onPress={() => onPick(a.id)} accessibilityRole="button" style={({ hovered }: Hover) => [s.item, hovered && s.over]}>
          <View style={[s.mark, s.aac]} />
          <View style={s.flex}>
            <Txt variant="small" bold numberOfLines={1}>
              {a.name}
            </Txt>
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {[a.holder, t.treesShort(a.trees)].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <ArrowRight size={16} color="#8B9678" />
        </Pressable>
      ))}
    </View>
  );
}

/** One tree on the map: where it stands on its path, then its neighbours. */
export function TreeCard({
  tree,
  position,
  onStep,
  onOpen,
  onBlock,
  onClose,
  orbit,
}: {
  tree: TimberPosition;
  position: [index: number, total: number];
  onStep: (by: 1 | -1) => void;
  onOpen: () => void;
  onBlock?: () => void;
  onClose: () => void;
  orbit?: { on: boolean; press: () => void } | null;
}) {
  const th = useTheme();
  const s = useStyles();
  const reached = STAGES.indexOf(tree.status);
  return (
    <PlaceCard
      testID="tree-card"
      closeID="tree-card-close"
      color={STAGE_COLORS[tree.status]}
      kind={tree.species_common ?? tree.species_scientific_name ?? fr.map.unknownSpecies}
      title={treeLabel(tree)}
      onClose={onClose}
    >
      <View style={s.path}>
        {STAGES.map((stage, i) => (
          <View key={stage} style={s.step}>
            <View style={s.rail}>
              <View style={[s.link, i === 0 && s.hidden, i <= reached && { backgroundColor: STAGE_COLORS[tree.status] }]} />
              <View style={[s.dot, s.bead, i <= reached && { backgroundColor: STAGE_COLORS[tree.status], borderColor: STAGE_COLORS[tree.status] }]} />
              <View style={[s.link, i === STAGES.length - 1 && s.hidden, i < reached && { backgroundColor: STAGE_COLORS[tree.status] }]} />
            </View>
            <Txt variant="caption" bold={i === reached} tone={i <= reached ? "ink" : "muted"} style={s.stepName} numberOfLines={1}>
              {fr.timber.stageOne[stage]}
            </Txt>
          </View>
        ))}
      </View>
      <Facts
        rows={[
          [t.species, tree.species_scientific_name],
          [t.diameter, tree.measured_dbh_cm != null ? t.dbh(tree.measured_dbh_cm) : null],
          [t.block, tree.aac_label],
          [fr.map.company, tree.org_name],
          [t.instruction, tree.kept ? t.kept : null],
        ]}
      />
      <Actions
        items={[
          { id: "tree-open", label: t.open, Icon: FileText, press: onOpen, main: true },
          onBlock ? { id: "tree-block", label: t.seeBlock, Icon: TreePine, press: onBlock } : null,
          orbit ? { id: "tree-orbit", label: t.orbit, Icon: RotateCw, press: orbit.press, on: orbit.on } : null,
        ]}
      />
      {position[1] > 1 ? (
        <View style={s.pager}>
          <Pressable testID="tree-previous" onPress={() => onStep(-1)} accessibilityRole="button" accessibilityLabel={t.previous} style={s.page}>
            <ArrowLeft size={18} color={th.c.olive} />
          </Pressable>
          <Txt variant="caption" tone="muted">
            {t.position(position[0] + 1, position[1])}
          </Txt>
          <Pressable testID="tree-next" onPress={() => onStep(1)} accessibilityRole="button" accessibilityLabel={t.next} style={s.page}>
            <ArrowRight size={18} color={th.c.olive} />
          </Pressable>
        </View>
      ) : null}
    </PlaceCard>
  );
}

export const PLACE_ICONS = { orbit: RotateCw, check: Satellite, trees: TreePine };

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  white: { color: "#FFFFFF" },
  soft: { color: th.c.onForestMuted },
  card: {
    position: "absolute",
    left: th.space.md,
    right: th.space.md,
    bottom: th.space.md,
    maxHeight: "54%",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: th.c.surface,
    shadowColor: th.c.shadow,
    shadowOpacity: 0.28,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  cardDesktop: { left: 16, right: "auto", bottom: "auto", top: 66, width: 348, maxHeight: "84%" },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.lg, paddingRight: th.space.sm, backgroundColor: th.c.forestDeep, borderBottomWidth: 2, borderBottomColor: th.c.gold },
  close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: th.space.lg, gap: th.space.md },
  mark: { width: 14, height: 14, borderRadius: 4 },
  aac: { backgroundColor: "#D4A017" },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: th.space.md, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: th.c.line },
  value: { flexShrink: 1, textAlign: "right" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  act: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: th.space.md, borderRadius: 10, borderWidth: 1, borderColor: th.c.olive },
  actMain: { backgroundColor: th.c.olive },
  over: { backgroundColor: th.c.surface2 },
  stages: { gap: th.space.sm },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: th.space.md, rowGap: 4 },
  stage: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  item: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 48, paddingHorizontal: th.space.xs, borderBottomWidth: 1, borderBottomColor: th.c.line, borderRadius: 6 },
  number: { minWidth: 32, height: 26, paddingHorizontal: 6, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  path: { flexDirection: "row" },
  step: { flex: 1, minWidth: 0, gap: 4 },
  rail: { flexDirection: "row", alignItems: "center" },
  link: { flex: 1, height: 3, backgroundColor: th.c.line },
  hidden: { opacity: 0 },
  bead: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: th.c.line, backgroundColor: th.c.surface },
  stepName: { textAlign: "center", fontSize: 11 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  page: { width: 44, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: th.c.line },
}));

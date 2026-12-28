import { Check, X } from "lucide-react-native";
import React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { useDesktop, useSystemInsets } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { THIN_SCROLL } from "../../screens/ministry/StickyBand";

const t = fr.map.panel;
type Hover = { pressed: boolean; hovered?: boolean };

/** Choices laid over the map: a card beside their button on a desktop, a sheet from the bottom on a phone. */
export function MapPanel({ testID, title, mark, side, onClose, top, foot, children }: { testID: string; title: string; mark?: React.ReactNode; side: "layers" | "filters"; onClose: () => void; top?: React.ReactNode; foot?: React.ReactNode; children: React.ReactNode }) {
  const s = useStyles();
  const desktop = useDesktop();
  const insets = useSystemInsets();
  const card = (
    <View style={[s.card, desktop ? s.cardDesktop : s.sheet]} testID={testID}>
      <View style={s.head}>
        <Txt variant="heading" tone="onForest" accessibilityRole="header">
          {title}
        </Txt>
        {mark}
        <View style={s.flex} />
        <Pressable testID={`${testID}-close`} onPress={onClose} accessibilityRole="button" accessibilityLabel={fr.map.close} style={s.close}>
          <X size={20} color="#FFFFFF" />
        </Pressable>
      </View>
      {top ? <View style={s.top}>{top}</View> : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={[s.scroll, THIN_SCROLL]} contentContainerStyle={[s.body, desktop || foot ? null : { paddingBottom: 24 + insets.bottom }]}>
        {children}
      </ScrollView>
      {foot ? <View style={[s.foot, desktop ? null : { paddingBottom: 12 + insets.bottom }]}>{foot}</View> : null}
    </View>
  );
  if (desktop) {
    return (
      <View style={[s.place, side === "layers" ? s.right : s.above]} pointerEvents="box-none">
        {card}
      </View>
    );
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={s.flex} onPress={onClose} accessibilityRole="button" accessibilityLabel={fr.map.close} />
        {card}
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function PanelGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.section}>
      <Txt variant="small" bold tone="muted" style={s.sectionTitle} accessibilityRole="header">
        {title}
      </Txt>
      {children}
    </View>
  );
}

/** A layer shown on the map or not. */
export function SwitchRow({
  testID,
  color,
  label,
  count,
  on,
  empty,
  onPress,
}: {
  testID: string;
  color: string;
  label: string;
  count?: number;
  on: boolean;
  /** Nothing to draw: said in words instead of a switch without effect. */
  empty?: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  const [over, setOver] = React.useState(false);
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={empty}
      onHoverIn={() => setOver(true)}
      onHoverOut={() => setOver(false)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on && !empty, disabled: Boolean(empty) }}
      style={[s.row, over && !empty && s.over]}
    >
      <View style={[s.mark, { backgroundColor: color }, (!on || empty) && s.faded]} />
      <Txt variant="small" tone={on && !empty ? "ink" : "muted"} numberOfLines={2} style={s.flex}>
        {label}
      </Txt>
      {empty ? (
        <Txt variant="caption" tone="muted">
          {t.empty}
        </Txt>
      ) : (
        <>
          {count != null ? (
            <Txt variant="small" bold numeric tone={on ? "ink" : "muted"}>
              {count}
            </Txt>
          ) : null}
          <View style={[s.track, on && s.trackOn]}>
            <View style={[s.knob, on && s.knobOn]} />
          </View>
        </>
      )}
    </Pressable>
  );
}

const SHOWN = 8;
export interface Choice {
  value: string;
  n: number;
}
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Choices whose name holds every word typed, whatever the accents; those starting with it come first. */
export function matching(items: Choice[], query: string): Choice[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const rank = (i: Choice) => (plain(i.value).startsWith(words[0]) ? 0 : 1);
  return items.filter((i) => words.every((w) => plain(i.value).includes(w))).sort((a, b) => rank(a) - rank(b));
}

/** Choices switched on and off one by one; several add up. */
export function ToggleList({ id, items, chosen, onToggle }: { id: string; items: Choice[]; chosen: string[]; onToggle: (v: string) => void }) {
  const th = useTheme();
  const s = useStyles();
  const [all, setAll] = React.useState(false);
  const long = items.length > SHOWN;
  // What is chosen stays in sight, wherever it stands in the list.
  const shown = all || !long ? items : items.filter((i, at) => at < SHOWN || chosen.includes(i.value));
  const left = items.length - shown.length;
  return (
    <View>
      {shown.map((item) => {
        const on = chosen.includes(item.value);
        return (
          <Pressable
            key={item.value}
            testID={`${id}-${item.value}`}
            onPress={() => onToggle(item.value)}
            accessibilityRole="checkbox"
            accessibilityLabel={`${item.value} (${item.n})`}
            accessibilityState={{ checked: on }}
            style={({ hovered }: Hover) => [s.pick, hovered && s.over, on && s.picked]}
          >
            <View style={[s.box, on && s.boxOn]}>{on ? <Check size={14} color={th.c.onOlive} strokeWidth={3} /> : null}</View>
            <Txt variant="small" bold={on} tone={item.n || on ? "ink" : "muted"} numberOfLines={1} style={s.flex}>
              {item.value}
            </Txt>
            <Txt variant="small" bold numeric tone={item.n ? "ink" : "muted"}>
              {item.n}
            </Txt>
          </Pressable>
        );
      })}
      {left > 0 || (all && long) ? (
        <Pressable testID={`${id}-more`} onPress={() => setAll((v) => !v)} accessibilityRole="button" style={s.more}>
          <Txt variant="caption" bold tone="olive">
            {all ? t.less : t.more(left)}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Which list is shown, with the number of choices in use in each. */
export function PanelTabs({ tabs, value, onPick }: { tabs: { key: string; label: string; used: number }[]; value: string; onPick: (key: string) => void }) {
  const s = useStyles();
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <Pressable key={tab.key} testID={`filter-tab-${tab.key}`} onPress={() => onPick(tab.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[s.tab, on && s.tabOn]}>
            <Txt variant="small" bold tone={on ? "olive" : "muted"}>
              {tab.label}
            </Txt>
            {tab.used ? (
              <View style={s.used}>
                <Txt variant="caption" bold tone="onOlive">
                  {tab.used}
                </Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const LOOKS: Record<string, { sky: string; far: string; near: string; line: string }> = {
  terrain: { sky: "#0E2B2C", far: "#2A5638", near: "#4B7445", line: "#E3C66A" },
  standard: { sky: "#B9D3D4", far: "#DCE4C8", near: "#EDF0E0", line: "#8B9678" },
  hybrid: { sky: "#123A52", far: "#1D3A20", near: "#2E5426", line: "#FFFFFF" },
};

/** Base maps, each with a small drawing of its colours. */
export function LookPicker({ looks, value, onPick }: { looks: [string, string][]; value: string; onPick: (v: string) => void }) {
  const s = useStyles();
  return (
    <View style={s.looks}>
      {looks.map(([key, label]) => {
        const c = LOOKS[key];
        const on = value === key;
        return (
          <Pressable
            key={key}
            testID={`base-${key}`}
            onPress={() => onPick(key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[s.look, on && s.lookOn]}
          >
            <Svg width="100%" height={38} viewBox="0 0 100 38" preserveAspectRatio="none">
              <Rect width="100" height="38" fill={c.sky} />
              <Path d="M0 24 18 10l14 10L52 6l20 16 12-8 16 12v12H0Z" fill={c.far} />
              <Path d="M0 32 22 20l20 10 24-12 34 16v4H0Z" fill={c.near} />
              <Path d="M0 32 22 20l20 10 24-12 34 16" fill="none" stroke={c.line} strokeWidth={1.4} />
            </Svg>
            <Txt variant="caption" bold={on} tone={on ? "olive" : "ink"} style={s.lookName} numberOfLines={1}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  place: { position: "absolute", width: 340 },
  right: { right: 68, top: 12, bottom: 96 },
  above: { left: 16, top: 66, bottom: 112, width: 348 },
  card: { backgroundColor: th.c.surface, overflow: "hidden", flexShrink: 1 },
  cardDesktop: { borderRadius: 14, maxHeight: "100%", shadowColor: th.c.shadow, shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  sheet: { maxHeight: "80%", borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 52, paddingLeft: th.space.lg, paddingRight: 6, backgroundColor: th.c.forestDeep, borderBottomWidth: 2, borderBottomColor: th.c.gold },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: th.space.lg, gap: th.space.lg },
  foot: { flexDirection: "row", alignItems: "center", gap: th.space.sm, padding: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  section: { gap: 2 },
  sectionTitle: { marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 42, paddingHorizontal: th.space.sm, borderRadius: 8 },
  over: { backgroundColor: th.c.surface2 },
  mark: { width: 14, height: 14, borderRadius: 4 },
  faded: { opacity: 0.3 },
  track: { width: 34, height: 20, borderRadius: 10, backgroundColor: th.c.line, padding: 2, justifyContent: "center" },
  trackOn: { backgroundColor: th.c.olive },
  knob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF" },
  knobOn: { alignSelf: "flex-end" },
  top: { paddingHorizontal: th.space.lg, paddingTop: th.space.md },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: th.c.line },
  tab: { flex: 1, minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderBottomWidth: 2, borderBottomColor: "transparent", marginBottom: -1 },
  tabOn: { borderBottomColor: th.c.gold },
  used: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: th.c.olive },
  pick: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 42, paddingHorizontal: th.space.sm, borderRadius: 8 },
  picked: { backgroundColor: th.c.oliveSoft },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: th.c.muted, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  more: { minHeight: 36, justifyContent: "center", paddingHorizontal: th.space.sm },
  looks: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  look: { flexBasis: "28%", flexGrow: 1, borderRadius: 10, borderWidth: 2, borderColor: th.c.line, overflow: "hidden", backgroundColor: th.c.surface },
  lookOn: { borderColor: th.c.gold },
  lookName: { textAlign: "center", paddingVertical: 5 },
}));

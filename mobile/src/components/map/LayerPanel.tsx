import { Search, X } from "lucide-react-native";
import React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, TextStyle, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { useDesktop, useSystemInsets } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { THIN_SCROLL } from "../../screens/ministry/StickyBand";

const t = fr.map.panel;
type Hover = { pressed: boolean; hovered?: boolean };

/** Choices laid over the map: a card beside their button on a desktop, a sheet from the bottom on a phone. */
export function MapPanel({ testID, title, side, onClose, foot, children }: { testID: string; title: string; side: "layers" | "filters"; onClose: () => void; foot?: React.ReactNode; children: React.ReactNode }) {
  const s = useStyles();
  const desktop = useDesktop();
  const insets = useSystemInsets();
  const card = (
    <View style={[s.card, desktop ? s.cardDesktop : s.sheet]} testID={testID}>
      <View style={s.head}>
        <Txt variant="heading" tone="onForest" style={s.flex} accessibilityRole="header">
          {title}
        </Txt>
        <Pressable testID={`${testID}-close`} onPress={onClose} accessibilityRole="button" accessibilityLabel={fr.map.close} style={s.close}>
          <X size={20} color="#FFFFFF" />
        </Pressable>
      </View>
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

const SHOWN = 5;
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The box itself shows the focus. */
const NO_RING = (Platform.OS === "web" ? { outlineStyle: "none" } : null) as TextStyle | null;

/** One value kept among many (company, species): typed or picked, a second press drops it. */
export function PickList({ id, label, items, value, onPick }: { id: string; label: string; items: { value: string; n: number }[]; value: string | null; onPick: (v: string | null) => void }) {
  const th = useTheme();
  const s = useStyles();
  const [all, setAll] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [typing, setTyping] = React.useState(false);
  const words = plain(query).split(/\s+/).filter(Boolean);
  // Names starting with what is typed come first.
  const rank = (i: { value: string }) => (plain(i.value).startsWith(words[0]) ? 0 : 1);
  const found = words.length ? items.filter((i) => words.every((w) => plain(i.value).includes(w))).sort((a, b) => rank(a) - rank(b)) : items;
  const long = found.length > SHOWN;
  // The choice in use stays in sight, wherever it stands in the list.
  const shown = all || !long ? found : found.filter((i, at) => at < SHOWN || i.value === value);
  const most = Math.max(1, ...items.map((i) => i.n));
  const choose = (v: string) => {
    onPick(value === v ? null : v);
    setQuery("");
  };
  return (
    <>
      <View style={[s.search, typing && s.searchOn]}>
        <Search size={16} color={th.c.muted} />
        <TextInput
          testID={`${id}-search`}
          style={[s.input, NO_RING]}
          value={query}
          onChangeText={setQuery}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onSubmitEditing={() => words.length && found.length && found[0].value !== value && choose(found[0].value)}
          placeholder={label}
          accessibilityLabel={label}
          placeholderTextColor={th.c.muted}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query ? (
          <Pressable testID={`${id}-search-clear`} onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel={t.clearSearch} hitSlop={10}>
            <X size={16} color={th.c.muted} />
          </Pressable>
        ) : null}
      </View>
      {shown.map((item) => {
        const on = value === item.value;
        return (
          <Pressable
            key={item.value}
            testID={`${id}-${item.value}`}
            onPress={() => choose(item.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ hovered }: Hover) => [s.pick, hovered && s.over, on && s.picked]}
          >
            <View style={s.pickLine}>
              <Txt variant="small" bold={on} numberOfLines={1} style={s.flex}>
                {item.value}
              </Txt>
              <Txt variant="small" bold numeric>
                {item.n}
              </Txt>
            </View>
            <View style={s.gauge}>
              <View style={[s.gaugeFill, { width: `${(item.n / most) * 100}%` }]} />
            </View>
          </Pressable>
        );
      })}
      {!found.length ? (
        <Txt variant="small" tone="muted" style={s.none} testID={`${id}-none`}>
          {t.noMatch}
        </Txt>
      ) : null}
      {long ? (
        <Pressable testID={`${id}-more`} onPress={() => setAll((v) => !v)} accessibilityRole="button" style={s.more}>
          <Txt variant="caption" bold tone="olive">
            {all ? t.less : t.more(found.length - shown.length)}
          </Txt>
        </Pressable>
      ) : null}
    </>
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
  above: { left: 380, top: 66, bottom: 92, justifyContent: "flex-end" },
  card: { backgroundColor: th.c.surface, overflow: "hidden", flexShrink: 1 },
  cardDesktop: { borderRadius: 14, maxHeight: "100%", shadowColor: th.c.shadow, shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  sheet: { maxHeight: "80%", borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  head: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: th.space.lg, paddingRight: 6, backgroundColor: th.c.forestDeep, borderBottomWidth: 2, borderBottomColor: th.c.gold },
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
  search: { flexDirection: "row", alignItems: "center", gap: th.space.sm, height: 42, paddingHorizontal: th.space.md, marginBottom: 4, borderRadius: 10, borderWidth: 1, borderColor: th.c.line, backgroundColor: th.c.surface },
  searchOn: { borderColor: th.c.olive },
  input: { flex: 1, minWidth: 0, height: 40, paddingVertical: 0, color: th.c.ink, fontSize: 15, fontFamily: th.fonts.body },
  none: { padding: th.space.sm },
  pick: { paddingHorizontal: th.space.sm, paddingVertical: 7, borderRadius: 8, gap: 5 },
  picked: { backgroundColor: th.c.surface2, borderLeftWidth: 3, borderLeftColor: th.c.gold },
  pickLine: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  gauge: { height: 3, borderRadius: 2, backgroundColor: th.c.line, overflow: "hidden" },
  gaugeFill: { height: 3, borderRadius: 2, backgroundColor: th.c.olive },
  more: { minHeight: 36, justifyContent: "center", paddingHorizontal: th.space.sm },
  looks: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  look: { flexBasis: "28%", flexGrow: 1, borderRadius: 10, borderWidth: 2, borderColor: th.c.line, overflow: "hidden", backgroundColor: th.c.surface },
  lookOn: { borderColor: th.c.gold },
  lookName: { textAlign: "center", paddingVertical: 5 },
}));

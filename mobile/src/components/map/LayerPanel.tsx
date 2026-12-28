import { ChevronDown, ChevronUp } from "lucide-react-native";
import React from "react";
import { Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const t = fr.map.panel;
type Hover = { pressed: boolean; hovered?: boolean };

/** One group of choices, folded or not, with its shortcut on the right. */
export function PanelSection({
  id,
  title,
  note,
  action,
  start = true,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  action?: { label: string; press: () => void; testID: string } | null;
  start?: boolean;
  children: React.ReactNode;
}) {
  const th = useTheme();
  const s = useStyles();
  const [open, setOpen] = React.useState(start);
  const Fold = open ? ChevronUp : ChevronDown;
  return (
    <View style={s.section}>
      <View style={s.head}>
        <Pressable
          testID={`section-${id}`}
          style={s.title}
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <Fold size={18} color={th.c.olive} />
          <Txt variant="heading">{title}</Txt>
          {note ? (
            <Txt variant="caption" tone="muted" numberOfLines={1} style={s.flex}>
              {note}
            </Txt>
          ) : null}
        </Pressable>
        {action ? (
          <Pressable testID={action.testID} onPress={action.press} accessibilityRole="button" style={s.action}>
            <Txt variant="caption" bold tone="olive">
              {action.label}
            </Txt>
          </Pressable>
        ) : null}
      </View>
      {open ? <View style={s.body}>{children}</View> : null}
    </View>
  );
}

/** A layer or a stage shown on the map or not. « Seul » keeps it alone. */
export function SwitchRow({
  testID,
  color,
  round,
  label,
  count,
  on,
  empty,
  onPress,
  onAlone,
}: {
  testID: string;
  color: string;
  round?: boolean;
  label: string;
  count?: number;
  on: boolean;
  /** Nothing to draw: said in words instead of a switch without effect. */
  empty?: boolean;
  onPress: () => void;
  onAlone?: () => void;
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
      <View style={[s.mark, round && s.round, { backgroundColor: color }, (!on || empty) && s.faded]} />
      <Txt variant="small" tone={on && !empty ? "ink" : "muted"} numberOfLines={2} style={s.flex}>
        {label}
      </Txt>
      {onAlone && over ? (
        <Pressable testID={`${testID}-alone`} onPress={onAlone} accessibilityRole="button" style={s.alone}>
          <Txt variant="caption" bold tone="olive">
            {t.alone}
          </Txt>
        </Pressable>
      ) : null}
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

/** One value kept among several (company, species): a second press drops it. */
export function PickList({ id, items, value, onPick }: { id: string; items: { value: string; label?: string; n: number }[]; value: string | null; onPick: (v: string | null) => void }) {
  const s = useStyles();
  const [all, setAll] = React.useState(false);
  const shown = all ? items : items.slice(0, 6);
  const most = Math.max(1, ...items.map((i) => i.n));
  return (
    <>
      {shown.map((item) => {
        const on = value === item.value;
        return (
          <Pressable
            key={item.value}
            testID={`${id}-${item.value}`}
            onPress={() => onPick(on ? null : item.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ hovered }: Hover) => [s.pick, hovered && s.over, on && s.picked]}
          >
            <View style={s.pickLine}>
              <Txt variant="small" bold={on} numberOfLines={1} style={s.flex}>
                {item.label ?? item.value}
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
      {items.length > 6 ? (
        <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" style={s.more}>
          <Txt variant="caption" bold tone="olive">
            {all ? t.less : t.more(items.length - 6)}
          </Txt>
        </Pressable>
      ) : null}
    </>
  );
}

const LOOKS: Record<string, { sky: string; far: string; near: string; line: string }> = {
  terrain: { sky: "#0E2B2C", far: "#2A5638", near: "#4B7445", line: "#E3C66A" },
  standard: { sky: "#B9D3D4", far: "#DCE4C8", near: "#EDF0E0", line: "#8B9678" },
  satellite: { sky: "#123A52", far: "#1D3A20", near: "#2E5426", line: "#2E5426" },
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
  section: { borderTopWidth: 1, borderTopColor: th.c.line, paddingVertical: th.space.sm },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  title: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: "row", alignItems: "center", gap: th.space.sm },
  action: { minHeight: 40, justifyContent: "center", paddingHorizontal: th.space.xs },
  body: { gap: 2, paddingBottom: th.space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 38, paddingHorizontal: th.space.sm, borderRadius: 8 },
  over: { backgroundColor: th.c.surface2 },
  mark: { width: 14, height: 14, borderRadius: 4 },
  round: { borderRadius: 7 },
  faded: { opacity: 0.3 },
  alone: { minHeight: 32, justifyContent: "center", paddingHorizontal: th.space.xs },
  track: { width: 34, height: 20, borderRadius: 10, backgroundColor: th.c.line, padding: 2, justifyContent: "center" },
  trackOn: { backgroundColor: th.c.olive },
  knob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF" },
  knobOn: { alignSelf: "flex-end" },
  pick: { paddingHorizontal: th.space.sm, paddingVertical: 7, borderRadius: 8, gap: 5 },
  picked: { backgroundColor: th.c.surface2, borderLeftWidth: 3, borderLeftColor: th.c.gold },
  pickLine: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  gauge: { height: 3, borderRadius: 2, backgroundColor: th.c.line, overflow: "hidden" },
  gaugeFill: { height: 3, borderRadius: 2, backgroundColor: th.c.olive },
  more: { minHeight: 36, justifyContent: "center", paddingHorizontal: th.space.sm },
  looks: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  look: { flexBasis: "46%", flexGrow: 1, borderRadius: 10, borderWidth: 2, borderColor: th.c.line, overflow: "hidden", backgroundColor: th.c.surface },
  lookOn: { borderColor: th.c.gold },
  lookName: { textAlign: "center", paddingVertical: 5 },
}));

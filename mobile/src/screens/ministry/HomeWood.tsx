import { ChevronRight } from "lucide-react-native";
import React from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { DashboardOverview, MonthActivity, RegistryStatus } from "../../api/client";
import { dec, short } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { motion } from "../../web/DesktopFrame";
import { STAGE_ICONS, STAGES } from "./WoodPath";

const t = fr.ministry;
const a = t.activity;

type Hover = { pressed: boolean; hovered?: boolean };

export function monthName(key: string, style: "long" | "short" = "long"): string {
  const date = new Date(Number(key.slice(0, 4)), Number(key.slice(5)) - 1, 15);
  return date.toLocaleDateString("fr-FR", style === "long" ? { month: "long", year: "numeric" } : { month: "short" });
}

/** Where every tree of the register stands today; a step opens the register on it. */
export function HomePath({ overview, onOpen }: { overview: DashboardOverview; onOpen: (stage?: RegistryStatus) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const wide = useWindowDimensions().width >= 1240;
  const h = overview.harvest;
  const count = (stage: RegistryStatus) => (stage === "inventorie" ? (h?.stems_standing ?? 0) : (h?.by_status?.[stage] ?? 0));
  const felled = h?.stems_felled ?? 0;
  const done = count("transforme");
  return (
    <Card style={[s.path, desktop && s.pathRow, desktop && !wide && s.pathWrap]} testID="home-path">
      {STAGES.map((stage, i) => {
        const Icon = STAGE_ICONS[stage];
        const label = fr.timber.stages[stage as keyof typeof fr.timber.stages];
        const n = count(stage).toLocaleString("fr-FR");
        return (
          <React.Fragment key={stage}>
            {desktop && i > 0 ? <ChevronRight size={18} color={theme.c.gold} strokeWidth={1.8} /> : null}
            <Pressable
              testID={`home-stage-${stage}`}
              onPress={() => {
                haptic("tap");
                onOpen(stage);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${label} : ${n}`}
              style={(state) => [s.step, desktop && s.flex, !desktop && s.stepPhone, !desktop && i > 0 && s.rule, (state as Hover).hovered && s.hover, state.pressed && s.pressed]}
            >
              <View style={s.disc}>
                <Icon size={desktop ? 22 : 18} color={theme.c.olive} strokeWidth={1.7} />
              </View>
              {desktop ? (
                <View style={s.shrink}>
                  <Txt variant="title" numeric>
                    {n}
                  </Txt>
                  <Txt variant="caption" tone="muted" numberOfLines={1}>
                    {label}
                  </Txt>
                </View>
              ) : (
                <>
                  <Txt variant="small" style={s.flex}>
                    {label}
                  </Txt>
                  <Txt variant="heading" numeric>
                    {n}
                  </Txt>
                </>
              )}
            </Pressable>
          </React.Fragment>
        );
      })}
      <View style={[s.rate, wide ? s.rateDesktop : s.rule, desktop && !wide && s.rateBelow]} testID="home-transformation">
        <Txt variant="title" numeric>
          {felled ? dec((done / felled) * 100, 0) : "–"}
          <Txt variant="small" bold tone="muted">{" %"}</Txt>
        </Txt>
        <View style={s.shrink}>
          <Txt variant="small" bold numberOfLines={1}>
            {t.path.rate}
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={2}>
            {t.path.basis(done.toLocaleString("fr-FR"), felled.toLocaleString("fr-FR"))}
          </Txt>
        </View>
      </View>
    </Card>
  );
}

const LINES = [
  { key: "felled", stage: "abattu", value: (m: MonthActivity) => m.felled_m3, count: (m: MonthActivity) => m.felled, unit: a.trees },
  { key: "moved", stage: "transporte", value: (m: MonthActivity) => m.moved_m3, count: (m: MonthActivity) => m.moved, unit: a.slips },
  { key: "transformed", stage: "transforme", value: (m: MonthActivity) => m.transformed_m3, count: (m: MonthActivity) => m.transformed, unit: a.trees },
] as const;

/**
 * Three aligned strips on one scale: the wood cut, moved and sawn each month.
 * A month under the pointer (or pressed) shows its three figures at once.
 */
export function HomeActivity({ months }: { months: MonthActivity[] }) {
  const s = useStyles();
  const desktop = useDesktop();
  const [hover, setHover] = React.useState<number | null>(null);
  const [pinned, setPinned] = React.useState<number | null>(null);
  const at = hover ?? pinned;
  const picked = at != null ? months[at] : null;
  const max = Math.max(0, ...months.flatMap((m) => LINES.map((line) => line.value(m))));
  const read = (get: (m: MonthActivity) => number) => (picked ? get(picked) : months.reduce((sum, m) => sum + get(m), 0));
  return (
    <Card style={s.activity} testID="home-activity">
      <View style={s.head}>
        <Txt variant="heading" accessibilityRole="header" numberOfLines={1} style={s.flex}>
          {a.title}
        </Txt>
        <Txt variant="small" bold tone={picked ? "olive" : "muted"} testID="activity-period">
          {picked ? monthName(picked.month) : a.last}
        </Txt>
      </View>
      {max === 0 ? (
        <Txt tone="muted">{a.none}</Txt>
      ) : (
        <View style={s.strips}>
          {LINES.map((line, row) => {
            const Icon = STAGE_ICONS[line.stage];
            const values = months.map(line.value);
            const top = values.indexOf(Math.max(...values));
            return (
              <View key={line.key} style={desktop ? s.strip : s.stripPhone}>
                <View style={[s.legend, desktop && s.legendDesktop]} testID={`activity-${line.key}`}>
                  <LineIcon Icon={Icon} />
                  <View style={desktop ? s.shrink : s.legendPhone}>
                    <Txt variant="small" bold numberOfLines={1}>
                      {a[line.key]}
                    </Txt>
                    <Txt variant="heading" numeric numberOfLines={1}>
                      {a.volume(short(read(line.value)))}
                    </Txt>
                    <Txt variant="caption" tone="muted" numeric numberOfLines={1}>
                      {line.unit(read(line.count))}
                    </Txt>
                  </View>
                </View>
                <View style={s.plot}>
                  <View style={s.columns}>
                    {months.map((m, i) => {
                      const value = line.value(m);
                      return (
                        <Pressable
                          key={m.month}
                          testID={`activity-${line.key}-${m.month}`}
                          onHoverIn={() => setHover(i)}
                          onHoverOut={() => setHover((cur) => (cur === i ? null : cur))}
                          onPress={() => {
                            haptic("select");
                            setPinned((cur) => (cur === i ? null : i));
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: at === i }}
                          accessibilityLabel={a.cell(a[line.key], monthName(m.month), a.volume(short(value)))}
                          style={[s.cell, at === i && s.cellOn]}
                        >
                          {value > 0 && at == null && i === top ? (
                            <Txt variant="caption" numeric tone="muted" numberOfLines={1}>
                              {short(value)}
                            </Txt>
                          ) : null}
                          <View
                            style={[
                              s.bar,
                              { height: value > 0 ? Math.max(3, Math.round((value / max) * BAR)) : 0 },
                              at != null && at !== i && s.dim,
                              motion("opacity", 140),
                            ]}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                  {row === LINES.length - 1 ? (
                    <View style={s.months}>
                      {months.map((m, i) => (
                        <Txt key={m.month} variant="caption" tone={at === i ? "ink" : "muted"} bold={at === i} numberOfLines={1} style={s.month}>
                          {desktop ? monthName(m.month, "short").replace(".", "") : monthName(m.month, "short").slice(0, 1).toUpperCase()}
                        </Txt>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
      <Txt variant="caption" tone="muted">
        {a.method}
      </Txt>
    </Card>
  );
}

function LineIcon({ Icon }: { Icon: (typeof STAGE_ICONS)[string] }) {
  const theme = useTheme();
  return <Icon size={20} color={theme.c.olive} strokeWidth={1.7} />;
}

const BAR = 46;

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  hover: { backgroundColor: th.c.surface2 },
  pressed: { opacity: 0.7 },
  path: { padding: th.space.sm, gap: 0, borderRadius: th.radius.md },
  pathRow: { flexDirection: "row", alignItems: "center", gap: th.space.xs },
  pathWrap: { flexWrap: "wrap" },
  rateBelow: { width: "100%", marginTop: th.space.xs, paddingTop: th.space.md },
  step: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 48, padding: th.space.sm, borderRadius: th.radius.sm + 2 },
  stepPhone: { borderRadius: 0 },
  disc: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: th.c.oliveSoft,
  },
  rate: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.sm },
  rateDesktop: { width: 290, borderLeftWidth: 1, borderLeftColor: th.c.line, paddingLeft: th.space.lg, marginLeft: th.space.sm },
  activity: { padding: th.space.lg, gap: th.space.md, borderRadius: th.radius.md, flexGrow: 1 },
  head: { flexDirection: "row", alignItems: "baseline", gap: th.space.md },
  strips: { flexGrow: 1, justifyContent: "space-between", gap: th.space.sm },
  strip: { flexDirection: "row", alignItems: "flex-start", gap: th.space.lg },
  stripPhone: { gap: 0 },
  legend: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  legendDesktop: { width: 128, alignItems: "flex-start" },
  legendPhone: { flex: 1, flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: th.space.sm },
  plot: { flex: 1, minWidth: 0 },
  columns: { flexDirection: "row", height: BAR + 20, borderBottomWidth: 1, borderBottomColor: th.c.line },
  cell: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "flex-end", borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  cellOn: { backgroundColor: th.c.surface2 },
  bar: { width: "56%", maxWidth: 24, backgroundColor: th.c.olive, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  dim: { opacity: 0.35 },
  months: { flexDirection: "row", paddingTop: 4 },
  month: { flex: 1, textAlign: "center" },
}));

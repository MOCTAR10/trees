import React from "react";
import { Pressable, View } from "react-native";

import { ProvinceSummary } from "../../api/client";
import GabonMap from "../../components/gabon/GabonMap";
import { provinceColor } from "../../components/gabon/geometry";
import { short } from "../../design/format";
import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";

const t = fr.ministry.map;

export type MapMetric = "surface" | "aac" | "organisations";

const METRICS: MapMetric[] = ["surface", "aac", "organisations"];

const VALUE: Record<MapMetric, (p: ProvinceSummary) => number> = {
  surface: (p) => p.surface_ha || 0,
  aac: (p) => p.aac ?? 0,
  organisations: (p) => p.organisations || 0,
};

const DETAIL: Record<MapMetric, (p: ProvinceSummary) => string> = {
  surface: (p) => (p.surface_ha > 0 ? t.titled(short(p.surface_ha), p.titles) : t.noTitle),
  aac: (p) => (p.aac ? t.aac(p.aac, p.aac_open ?? 0) : t.noAac),
  organisations: (p) => (p.organisations ? t.organisations(p.organisations) : t.noOrganisation),
};

interface Props {
  provinces: ProvinceSummary[];
  height: number;
  /** Granted area of the titles whose province is unknown (absent from the map). */
  unplacedHa?: number;
  focus?: string | null;
  onFocus?: (code: string | null) => void;
  onOpen?: (code: string) => void;
}

/** Map of the provinces with a choice of figure, its legend and its total. */
export default function ProvinceMap({ provinces, height, unplacedHa = 0, focus, onFocus, onOpen }: Props) {
  const s = useStyles();
  const [metric, setMetric] = React.useState<MapMetric>("surface");
  const value = VALUE[metric];
  const values = React.useMemo(() => Object.fromEntries(provinces.map((p) => [p.code, value(p)])), [provinces, value]);
  const figures = Object.values(values);
  const total = figures.reduce((sum, v) => sum + v, 0);
  const max = Math.max(0, ...figures);
  const text = t.metrics[metric];

  return (
    <View style={s.root} testID="province-map">
      <View style={s.switch} accessibilityRole="tablist" accessibilityLabel={t.choose}>
        {METRICS.map((key) => {
          const on = key === metric;
          return (
            <Pressable
              key={key}
              testID={`map-metric-${key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (!on) haptic("select");
                setMetric(key);
              }}
              style={(state) => [s.option, on && s.optionOn, (state as { hovered?: boolean }).hovered && !on && s.optionHover]}
            >
              <Txt variant="small" bold={on} style={on ? s.optionTextOn : s.optionText}>
                {t.metrics[key].tab}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <GabonMap
        provinces={provinces}
        values={values}
        detail={DETAIL[metric]}
        focus={focus}
        onFocus={onFocus}
        onOpen={onOpen}
        height={height}
      />
      <View style={s.legend}>
        <View style={s.legendText}>
          <Txt variant="small" bold style={s.light} testID="map-total">
            {metric === "organisations" ? text.title : `${text.title} : ${short(total)}${text.unit}`}
          </Txt>
          {metric === "surface" && unplacedHa >= 1 ? (
            <Txt variant="caption" style={s.light} testID="map-unplaced">
              {t.unplaced(short(unplacedHa))}
            </Txt>
          ) : null}
          <Txt variant="caption" style={s.muted}>
            {t.credit}
          </Txt>
        </View>
        <View style={s.scale}>
          <Txt variant="caption" style={s.muted}>
            0
          </Txt>
          <View style={s.ramp}>
            {[0, 0.05, 0.35, 0.7, 1].map((k) => (
              <View key={k} style={[s.step, { backgroundColor: provinceColor(k) }]} />
            ))}
          </View>
          <Txt variant="caption" style={s.muted}>
            {`${short(max)}${text.unit}`}
          </Txt>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  root: { gap: th.space.sm },
  light: { color: th.c.onForest },
  muted: { color: th.c.onForestMuted },
  switch: {
    flexDirection: "row",
    alignSelf: "center",
    maxWidth: "100%",
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    padding: 3,
    gap: 2,
    zIndex: 1,
  },
  option: { minHeight: 34, justifyContent: "center", paddingHorizontal: th.space.md, borderRadius: th.radius.sm + 1, flexShrink: 1 },
  optionOn: { backgroundColor: th.c.goldBright },
  optionHover: { backgroundColor: "rgba(255,255,255,0.1)" },
  optionText: { color: th.c.onForest },
  optionTextOn: { color: "#1B2114" },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: th.space.md,
  },
  legendText: { gap: 1, flexShrink: 1, minHeight: 54, justifyContent: "center" },
  scale: { flexDirection: "row", alignItems: "center", gap: 6 },
  ramp: { flexDirection: "row", borderRadius: 2, overflow: "hidden" },
  step: { width: 20, height: 10 },
}));
